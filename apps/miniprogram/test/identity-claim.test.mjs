import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const runtime = readFileSync(new URL('../components/identity-claim/index.js', import.meta.url), 'utf8');

test('identity claim requires only name and school or staff number, then resumes the current flow', async () => {
  let definition;
  const commands = [];
  vm.runInNewContext(runtime, {
    exports: {}, Component(value) { definition = value; },
    require() { return { callCommand: async (_service, command) => { commands.push(command); return { result: { claimed: true } }; } }; },
  });
  const events = [];
  const component = { ...definition.methods, data: { ...definition.data }, setData(change) { Object.assign(this.data, change); }, triggerEvent(name) { events.push(name); } };
  await component.submit();
  assert.equal(component.data.error, '请填写姓名和学号或工号。');
  component.onInput({ currentTarget: { dataset: { field: 'name' } }, detail: { value: '张三' } });
  component.onInput({ currentTarget: { dataset: { field: 'memberNo' } }, detail: { value: ' 12345 ' } });
  await component.submit();
  assert.equal(commands.length, 1);
  assert.equal(commands[0].command, 'claimMember');
  assert.equal(commands[0].name, '张三');
  assert.equal(commands[0].memberNo, '12345');
  assert.equal(commands[0].organizationId, undefined);
  assert.deepEqual(events, ['claimed']);
});

test('cloud function failures show a short claim message without internal stack traces', async () => {
  let definition;
  vm.runInNewContext(runtime, {
    exports: {}, Component(value) { definition = value; },
    require() { return { callCommand: async () => { throw new Error('cloud.callFunction:fail Error: errCode: -504002 functions execute fail | errMsg: Error: Organization, name and member number are required. at /var/user/runtime/identity/src/cloud-function-entry.js:59:23'); } }; },
  });
  const component = { ...definition.methods, data: { ...definition.data, name: '张三', memberNo: '12345' }, setData(change) { Object.assign(this.data, change); }, triggerEvent() {} };
  await component.submit();
  assert.equal(component.data.error, '认领服务尚未更新，请稍后重试。');
  assert.doesNotMatch(component.data.error, /cloud\.callFunction|\/var\/user/);
});
