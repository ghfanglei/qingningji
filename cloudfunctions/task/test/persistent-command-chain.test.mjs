import assert from 'node:assert/strict';
import test from 'node:test';

import { createTaskCloudCommandRouter } from '../src/cloud-command-router.ts';
import { createPersistentTaskManagerCommandHandler } from '../src/persistent-manager-command-handler.ts';
import { createPersistentTaskMemberCommandHandler } from '../src/persistent-member-command-handler.ts';
import { createPersistentTaskService } from '../src/persistent-task-service.ts';
import { createInMemoryTaskRepository } from '../src/repository.ts';

const now = () => new Date('2026-09-01T08:00:00Z');
const memberGrant = { userId: 'member-user', organizationId: 'org-1', role: 'member', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: [] };
const managerGrant = { userId: 'manager-a', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: ['task.manage'] };

async function createFixture() {
  const service = createPersistentTaskService({ repository: createInMemoryTaskRepository(), now });
  await service.publish({
    id: 'task-a', organizationId: 'org-1', managerId: 'manager-a', name: '阅读反馈', dueAt: '2026-09-01T09:00:00Z', allowLate: true, participantIds: ['member-1'],
  });
  const memberHandler = createPersistentTaskMemberCommandHandler({ service, now });
  const managerHandler = createPersistentTaskManagerCommandHandler({ service, now });
  const contexts = new Map([
    ['member-open-id', { kind: 'member', userId: 'member-user', organizationId: 'org-1', memberProfileId: 'member-1', grants: [memberGrant] }],
    ['manager-open-id', { kind: 'manager', userId: 'manager-a', organizationId: 'org-1', grants: [managerGrant] }],
  ]);
  return createTaskCloudCommandRouter({ resolveContext: (openId) => contexts.get(openId), memberHandler, managerHandler });
}

test('routes a trusted member submission through administrator review and back to the member', async () => {
  const router = await createFixture();

  assert.equal((await router.handle({ openId: 'member-open-id', command: 'task.mine' }))[0].status, 'not_submitted');
  const submission = await router.handle({
    openId: 'member-open-id',
    command: 'task.submit',
    input: { taskId: 'task-a', memberProfileId: 'spoofed-member', content: '阅读反馈', fileIds: ['cloud://feedback.pdf'] },
  });
  assert.equal(submission.memberProfileId, 'member-1');

  const submissions = await router.handle({ openId: 'manager-open-id', command: 'task.submissions', input: { managerId: 'manager-b' } });
  assert.deepEqual(submissions.map((item) => item.id), [submission.id]);
  const reviewed = await router.handle({
    openId: 'manager-open-id',
    command: 'task.review',
    input: { submissionId: submission.id, score: 92, memberVisibleFeedback: '结构清晰', reviewerUserId: 'manager-b' },
  });
  assert.equal(reviewed.reviewerUserId, 'manager-a');

  const [memberTask] = await router.handle({ openId: 'member-open-id', command: 'task.mine' });
  assert.deepEqual({ status: memberTask.status, score: memberTask.score, feedback: memberTask.memberVisibleFeedback }, { status: 'reviewed', score: 92, feedback: '结构清晰' });
});

test('rejects persistent task commands without the required active authorization', async () => {
  const service = createPersistentTaskService({ repository: createInMemoryTaskRepository(), now });
  const memberHandler = createPersistentTaskMemberCommandHandler({ service, now });
  const managerHandler = createPersistentTaskManagerCommandHandler({ service, now });

  await assert.rejects(
    () => memberHandler.handle({ context: { userId: 'member-user', organizationId: 'org-1', memberProfileId: 'member-1', grants: [] }, command: 'task.mine', input: {} }),
    /authorization/i,
  );
  await assert.rejects(
    () => managerHandler.handle({ context: { userId: 'manager-a', organizationId: 'org-1', grants: [{ ...managerGrant, permissionCodes: [] }] }, command: 'task.submissions', input: {} }),
    /permission/i,
  );
});

test('uses the trusted manager context for task definition CRUD commands', async () => {
  const router = await createFixture();

  const created = await router.handle({
    openId: 'manager-open-id',
    command: 'task.create',
    input: {
      id: 'task-b', organizationId: 'forged-org', managerId: 'manager-b', name: '阶段总结', description: '提交阶段总结。',
      dueAt: '2026-09-08T09:00:00Z', allowLate: true, participantIds: ['member-1'], fileTypes: 'PDF', maxFileSizeMb: 10,
    },
  });
  assert.deepEqual({ organizationId: created.organizationId, managerId: created.managerId }, { organizationId: 'org-1', managerId: 'manager-a' });
  assert.deepEqual((await router.handle({ openId: 'manager-open-id', command: 'task.list' })).map((item) => item.id), ['task-a', 'task-b']);

  const updated = await router.handle({
    openId: 'manager-open-id', command: 'task.update', input: { taskId: 'task-b', name: '阶段总结（修订）', managerId: 'manager-b' },
  });
  assert.equal(updated.name, '阶段总结（修订）');
  assert.equal(updated.managerId, 'manager-a');
  assert.equal(await router.handle({ openId: 'manager-open-id', command: 'task.delete', input: { taskId: 'task-b', managerId: 'manager-b' } }), true);
  assert.deepEqual((await router.handle({ openId: 'manager-open-id', command: 'task.list' })).map((item) => item.id), ['task-a']);
});

test('only an assigned member can obtain a task attachment link', async () => {
  const service = createPersistentTaskService({ repository: createInMemoryTaskRepository(), now });
  await service.publish({ id: 'task-file', organizationId: 'org-1', managerId: 'manager-a', dueAt: '2026-09-02T09:00:00Z', allowLate: false, participantIds: ['member-1'], attachmentFileIds: ['cloud://task-file.pdf'] });
  const handler = createPersistentTaskMemberCommandHandler({ service, now, getTempFileURL: async () => ({ fileList: [{ tempFileURL: 'https://example.com/signed' }] }) });
  const context = { userId: 'member-user', organizationId: 'org-1', memberProfileId: 'member-1', grants: [memberGrant] };
  assert.deepEqual(await handler.handle({ context, command: 'task.attachment-url', input: { fileId: 'cloud://task-file.pdf' } }), { url: 'https://example.com/signed' });
  await assert.rejects(() => handler.handle({ context: { ...context, memberProfileId: 'member-2' }, command: 'task.attachment-url', input: { fileId: 'cloud://task-file.pdf' } }), /not assigned/i);
});
