import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const runtime = readFileSync(new URL('../pages/profile/index.js', import.meta.url), 'utf8');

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
