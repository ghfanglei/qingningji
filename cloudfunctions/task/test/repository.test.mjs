import assert from 'node:assert/strict';
import test from 'node:test';

import { createInMemoryTaskRepository } from '../src/repository.ts';

function taskA(overrides = {}) {
  return {
    id: 'task-a',
    organizationId: 'org-1',
    managerId: 'manager-a',
    name: '阅读反馈',
    description: '提交本周阅读反馈。',
    dueAt: '2026-09-01T09:00:00Z',
    allowLate: true,
    participantIds: ['member-1', 'member-2'],
    ...overrides,
  };
}

test('stores task participant snapshots without leaking mutable values', async () => {
  const repository = createInMemoryTaskRepository();
  const savedInput = taskA();
  await repository.saveTask(savedInput);
  await repository.saveTask(taskA({ id: 'task-b', managerId: 'manager-b', participantIds: ['member-1'] }));

  savedInput.participantIds.push('outside-change');
  const assigned = await repository.listTasksForMember('member-1');
  assigned[0].participantIds.push('returned-change');

  assert.deepEqual((await repository.getTask('task-a'))?.participantIds, ['member-1', 'member-2']);
  assert.deepEqual(assigned.map((task) => task.id), ['task-a', 'task-b']);
  assert.deepEqual(await repository.listTasksForMember('unknown-member'), []);
});

test('creates independent submission versions for each task member', async () => {
  const repository = createInMemoryTaskRepository();
  await repository.saveTask(taskA());

  const first = await repository.createSubmissionVersion({
    taskId: 'task-a', memberProfileId: 'member-1', content: '初稿', fileIds: ['cloud://draft.pdf'], late: false, submittedAt: '2026-09-01T08:00:00Z', status: 'submitted',
  });
  const second = await repository.createSubmissionVersion({
    taskId: 'task-a', memberProfileId: 'member-1', content: '修改稿', fileIds: [], late: false, submittedAt: '2026-09-01T08:10:00Z', status: 'submitted',
  });
  const otherMember = await repository.createSubmissionVersion({
    taskId: 'task-a', memberProfileId: 'member-2', content: '另一份', fileIds: [], late: false, submittedAt: '2026-09-01T08:20:00Z', status: 'submitted',
  });

  assert.deepEqual([first.version, second.version, otherMember.version], [1, 2, 1]);
  assert.equal(first.id, 'submission-task-a-member-1-1');
  assert.deepEqual((await repository.listSubmissionsForMember('member-1')).map((item) => item.id), [first.id, second.id]);
  assert.deepEqual((await repository.listSubmissionsForManager({ organizationId: 'org-1', managerId: 'manager-a' })).map((item) => item.id), [first.id, second.id, otherMember.id]);
  first.fileIds.push('outside-change');
  assert.deepEqual((await repository.getSubmission(first.id))?.fileIds, ['cloud://draft.pdf']);
});

test('updates a submission only inside its administrator workspace', async () => {
  const repository = createInMemoryTaskRepository();
  await repository.saveTask(taskA());
  const submission = await repository.createSubmissionVersion({
    taskId: 'task-a', memberProfileId: 'member-1', content: '阅读反馈', fileIds: [], late: false, submittedAt: '2026-09-01T08:00:00Z', status: 'submitted',
  });

  assert.equal(await repository.updateSubmission({
    organizationId: 'org-1', managerId: 'manager-b', submissionId: submission.id, status: 'reviewed', score: 88, memberVisibleFeedback: '越权修改', reviewerUserId: 'manager-b', reviewedAt: '2026-09-01T08:30:00Z',
  }), undefined);

  const reviewed = await repository.updateSubmission({
    organizationId: 'org-1', managerId: 'manager-a', submissionId: submission.id, status: 'reviewed', score: 92, memberVisibleFeedback: '结构清晰', reviewerUserId: 'manager-a', reviewedAt: '2026-09-01T08:30:00Z',
  });

  assert.deepEqual(
    { status: reviewed?.status, score: reviewed?.score, feedback: reviewed?.memberVisibleFeedback, reviewer: reviewed?.reviewerUserId },
    { status: 'reviewed', score: 92, feedback: '结构清晰', reviewer: 'manager-a' },
  );
});

test('lists, updates, and deletes tasks only inside the owning administrator workspace', async () => {
  const repository = createInMemoryTaskRepository();
  await repository.saveTask(taskA());
  await repository.saveTask(taskA({ id: 'task-b', managerId: 'manager-b', name: '其他管理员任务' }));

  assert.deepEqual(
    (await repository.listTasksForManager({ organizationId: 'org-1', managerId: 'manager-a' })).map((item) => item.id),
    ['task-a'],
  );
  assert.equal(await repository.updateTask({
    organizationId: 'org-1', managerId: 'manager-b', taskId: 'task-a', changes: { name: '越权修改' },
  }), undefined);

  const updated = await repository.updateTask({
    organizationId: 'org-1', managerId: 'manager-a', taskId: 'task-a', changes: { name: '阅读反馈（修订）', participantIds: ['member-2'] },
  });
  assert.equal(updated?.name, '阅读反馈（修订）');
  assert.deepEqual(updated?.participantIds, ['member-2']);
  assert.equal(await repository.deleteTask({ organizationId: 'org-1', managerId: 'manager-b', taskId: 'task-a' }), false);
  assert.equal(await repository.deleteTask({ organizationId: 'org-1', managerId: 'manager-a', taskId: 'task-a' }), true);
  assert.equal(await repository.getTask('task-a'), undefined);
});
