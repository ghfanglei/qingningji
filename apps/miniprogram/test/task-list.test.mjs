import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';
import { needsRosterClaim } from '../services/identity-access.ts';
import { formatLocalDateTime } from '../services/date-time.ts';

const app = await readFile(new URL('../app.json', import.meta.url), 'utf8');
const view = await readFile(new URL('../pages/task-list/index.wxml', import.meta.url), 'utf8');
const script = await readFile(new URL('../pages/task-list/index.ts', import.meta.url), 'utf8');
const runtime = await readFile(new URL('../pages/task-list/index.js', import.meta.url), 'utf8');

test('member task list loads personal task status and links returned work back to submission', () => {
  assert.match(app, /pages\/task-list\/index/);
  assert.match(script, /callCommand\('task', \{ command: 'task\.mine', organizationId: selected\.organizationId, managerId: selected\.managerId \}\)/);
  assert.match(script, /待评分/);
  assert.match(script, /需修改/);
  assert.match(script, /已评分/);
  assert.match(view, /修改后重新提交/);
  assert.match(view, /item\.name/);
  assert.match(view, /item\.displayDueAt/);
  assert.match(view, /item\.fileTypes/);
  assert.match(script, /pages\/task-submit\/index\?taskId=/);
  assert.match(view, /<app-nav current="tasks"\/>/);
});

test('task deadlines display in local readable form instead of raw ISO text', async () => {
  let definition;
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require(path) { if (path.includes('identity-access')) return { needsRosterClaim }; if (path.includes('date-time')) return { formatLocalDateTime }; return { callCommand: async (name) => name === 'identity'
      ? { result: { organizations: [{ id: 'org', name: '组织', memberWorkspaces: [{ managerId: 'owner', memberNo: '001', groups: ['一组'] }] }] } }
      : { result: [{ taskId: 'task-1', name: '提交资料', dueAt: '2099-10-07T12:30:00.000Z', status: 'not_submitted' }] } }; },
    Date,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.loadTasks();
  assert.match(page.data.tasks[0].displayDueAt, /2099/);
  assert.doesNotMatch(page.data.tasks[0].displayDueAt, /T12:30:00\.000Z/);
});

test('task flow offers an inline identity claim when no roster is linked', async () => {
  let definition;
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require(path) { if (path.includes('identity-access')) return { needsRosterClaim }; return { callCommand: async () => ({ result: { organizations: [] } }) }; },
    wx: {}, Date,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.loadTasks();
  assert.equal(page.data.claimRequired, true);
  page.openClaim();
  assert.equal(page.data.claimVisible, true);
});

test('super administrator without roster identity is not asked to claim for the task list', async () => {
  let definition;
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require(path) { if (path.includes('identity-access')) return { needsRosterClaim }; return { callCommand: async () => ({ result: { organizations: [{ id: 'org', grants: [{ role: 'super_admin' }] }] } }) }; },
    wx: {}, Date,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.loadTasks();
  assert.equal(page.data.claimRequired, false);
  assert.equal(page.data.tasks.length, 0);
});

test('member task list puts newer publications before tasks with later deadlines', async () => {
  let definition;
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require(path) { if (path.includes('identity-access')) return { needsRosterClaim }; if (path.includes('date-time')) return { formatLocalDateTime }; return { callCommand: async (name) => name === 'identity'
      ? { result: { organizations: [{ id: 'org', name: '组织', memberWorkspaces: [{ managerId: 'owner', memberNo: '001' }] }] } }
      : { result: [
        { taskId: 'older', createdAt: '2026-10-01T00:00:00Z', dueAt: '2099-12-01T00:00:00Z', status: 'not_submitted' },
        { taskId: 'newer', createdAt: '2026-10-08T00:00:00Z', dueAt: '2099-10-09T00:00:00Z', status: 'not_submitted' },
      ] } }; }, Date,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.loadTasks();
  assert.deepEqual(Array.from(page.data.tasks, (item) => item.taskId), ['newer', 'older']);
});
