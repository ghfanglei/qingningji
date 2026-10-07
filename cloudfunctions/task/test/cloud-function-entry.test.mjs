import assert from 'node:assert/strict';
import test from 'node:test';

import { createTaskCloudFunction } from '../src/index.ts';
import { createCloudBaseTaskRepository } from '../src/cloudbase-repository.ts';
import { createMemoryCloudDatabase } from './support/memory-cloud-database.mjs';

async function seed(database, collection, id, data) {
  await database.collection(collection).doc(id).set({ data: { id, ...data } });
}

test('uses trusted WeChat context for flat mini-program submission and administrator review', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'users', 'member-user', { openId: 'member-open-id', status: 'active' });
  await seed(database, 'users', 'manager-a', { openId: 'manager-open-id', status: 'active' });
  await seed(database, 'memberProfiles', 'member-1', { userId: 'member-user', organizationId: 'org-1', managerId: 'manager-a', name: '林青', memberNo: '20260001' });
  await seed(database, 'roleGrants', 'member-grant', { userId: 'member-user', organizationId: 'org-1', role: 'member', status: 'active', startAt: '2026-08-01', permissionCodes: [] });
  await seed(database, 'roleGrants', 'manager-grant', { userId: 'manager-a', organizationId: 'org-1', role: 'admin', status: 'active', startAt: '2026-08-01', permissionCodes: ['task.manage'] });
  await createCloudBaseTaskRepository({ database, now: () => new Date('2026-09-01T08:00:00Z') }).saveTask({
    id: 'task-a', organizationId: 'org-1', managerId: 'manager-a', name: '阅读反馈', dueAt: '2026-09-01T09:00:00Z', allowLate: true, participantIds: ['member-1'],
  });

  let trustedOpenId = 'member-open-id';
  const initCalls = [];
  const cloud = {
    DYNAMIC_CURRENT_ENV: Symbol('current-environment'),
    init(options) { initCalls.push(options); },
    database() { return database; },
    getWXContext() { return { OPENID: trustedOpenId }; },
  };
  const main = createTaskCloudFunction({ cloud, now: () => new Date('2026-09-01T08:00:00Z') });

  assert.equal((await main({ openId: 'manager-open-id', command: 'task.mine' }))[0].status, 'not_submitted');
  const submission = await main({ openId: 'manager-open-id', command: 'task.submit', taskId: 'task-a', content: '阅读反馈', fileIds: ['cloud://feedback.pdf'] });
  assert.equal(submission.memberProfileId, 'member-1');

  trustedOpenId = 'manager-open-id';
  const [managedSubmission] = await main({ command: 'task.submissions' });
  await main({ command: 'task.review', input: { submissionId: managedSubmission.id, score: 92, memberVisibleFeedback: '结构清晰' } });

  trustedOpenId = 'member-open-id';
  const [memberTask] = await main({ command: 'task.mine' });
  assert.deepEqual({ status: memberTask.status, score: memberTask.score }, { status: 'reviewed', score: 92 });
  assert.deepEqual(initCalls, [{ env: cloud.DYNAMIC_CURRENT_ENV }]);
});

test('rejects a cloud-function request without a trusted WeChat openId', async () => {
  const database = createMemoryCloudDatabase();
  const cloud = { init() {}, database: () => database, getWXContext: () => ({}) };
  const main = createTaskCloudFunction({ cloud });

  await assert.rejects(() => main({ openId: 'forged-open-id', command: 'task.mine' }), /WeChat identity/i);
});

test('rejects missing commands and malformed nested command input', async () => {
  const database = createMemoryCloudDatabase();
  const cloud = {
    init() {},
    database: () => database,
    getWXContext: () => ({ OPENID: 'trusted-open-id' }),
  };
  const main = createTaskCloudFunction({ cloud });

  await assert.rejects(() => main({}), /command is required/i);
  await assert.rejects(() => main({ command: 'task.mine', input: [] }), /input must be an object/i);
});
