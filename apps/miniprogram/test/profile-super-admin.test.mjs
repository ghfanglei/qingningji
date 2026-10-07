import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const runtime = readFileSync(new URL('../pages/profile/index.js', import.meta.url), 'utf8');
const markup = readFileSync(new URL('../pages/profile/index.wxml', import.meta.url), 'utf8');

test('super administrator account displays its role without a roster claim', async () => {
  let definition;
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require() { return { callCommand: async (_name, input) => ({ result: input.command === 'identity.session'
      ? { organizations: [{ id: 'org', name: '青柠集ONE', memberName: '', memberNo: '', grants: [{ role: 'super_admin' }] }] }
      : [] }), identityLoadError: () => '读取失败' }; },
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.loadIdentity();
  assert.equal(page.data.roleLabel, '超级管理员');
  assert.equal(page.data.organizationName, '青柠集ONE');
  assert.equal(page.data.memberNo, '');
  assert.equal(page.data.canApply, false);
});

test('administrator application opens in a dialog and closes after submission', async () => {
  let definition;
  const calls = [];
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require() { return { callCommand: async (_name, input) => {
      calls.push(input);
      return { result: input.command === 'identity.session'
        ? { organizations: [{ id: 'org', name: '青柠集ONE', memberName: '张三', memberProfileId: 'member-1', grants: [] }] }
        : [] };
    }, identityLoadError: () => '读取失败' }; },
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.loadIdentity();
  assert.equal(page.data.canApply, true);
  assert.equal(page.data.applicationDialogOpen, false);
  assert.match(markup, /bindtap="openApplication"/);
  assert.match(markup, /wx:if="\{\{applicationDialogOpen\}\}" class="application-overlay"/);
  page.openApplication();
  assert.equal(page.data.applicationDialogOpen, true);
  page.onApplicationPurpose({ detail: { value: '管理班级任务与签到' } });
  page.onFeeAcknowledgement({ detail: { value: ['acknowledged'] } });
  await page.applyForManager();
  assert.equal(calls.some((call) => call.command === 'identity.manager-application.submit'), true);
  assert.equal(page.data.applicationDialogOpen, false);
  assert.match(page.data.applicationStatus, /待超级管理员审核/);
});
