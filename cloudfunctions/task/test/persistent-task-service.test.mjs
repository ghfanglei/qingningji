import assert from 'node:assert/strict';
import test from 'node:test';

import { createPersistentTaskService } from '../src/persistent-task-service.ts';
import { createInMemoryTaskRepository } from '../src/repository.ts';

const scope = { organizationId: 'org-1', managerId: 'manager-a' };

function createService(now = '2026-09-01T08:00:00Z') {
  return createPersistentTaskService({
    repository: createInMemoryTaskRepository(),
    now: () => new Date(now),
  });
}

function task(overrides = {}) {
  return {
    id: 'task-a',
    ...scope,
    name: '阅读反馈',
    description: '提交本周阅读反馈。',
    fileTypes: 'PDF、Word',
    maxFileSizeMb: 20,
    dueAt: '2026-09-01T09:00:00Z',
    allowLate: true,
    participantIds: ['member-1'],
    ...overrides,
  };
}

test('shows an assigned task before the member submits it', async () => {
  const service = createService();
  await service.publish(task());

  assert.deepEqual(await service.listForMember({ memberProfileId: 'member-1' }), [{
    taskId: 'task-a',
    name: '阅读反馈',
    description: '提交本周阅读反馈。',
    dueAt: '2026-09-01T09:00:00Z',
    allowLate: true,
    fileTypes: 'PDF、Word',
    maxFileSizeMb: 20,
    status: 'not_submitted',
  }]);
  assert.deepEqual(await service.listForMember({ memberProfileId: 'outside-member' }), []);
});

test('creates submission versions only for eligible members and returns the latest version', async () => {
  const service = createService();
  await service.publish(task());

  await assert.rejects(
    () => service.submit({ taskId: 'task-a', memberProfileId: 'outside-member', content: '越权提交' }),
    /participant/i,
  );
  const first = await service.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '初稿', fileIds: ['cloud://draft.pdf'] });
  const second = await service.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '修改稿', link: 'https://example.com/final' });

  assert.deepEqual([first.version, second.version], [1, 2]);
  assert.deepEqual(await service.listForMember({ memberProfileId: 'member-1' }), [{
    taskId: 'task-a',
    name: '阅读反馈',
    description: '提交本周阅读反馈。',
    dueAt: '2026-09-01T09:00:00Z',
    allowLate: true,
    fileTypes: 'PDF、Word',
    maxFileSizeMb: 20,
    submissionId: second.id,
    content: '修改稿',
    link: 'https://example.com/final',
    fileIds: [],
    version: 2,
    status: 'submitted',
    late: false,
  }]);
});

test('enforces late-submission rules from the stored task', async () => {
  const rejectingService = createService('2026-09-01T10:00:00Z');
  await rejectingService.publish(task({ allowLate: false }));
  await assert.rejects(
    () => rejectingService.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '迟交' }),
    /late submissions/i,
  );

  const acceptingService = createService('2026-09-01T10:00:00Z');
  await acceptingService.publish(task({ allowLate: true, lateDueAt: '2026-09-01T11:00:00Z' }));
  const late = await acceptingService.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '迟交' });
  assert.deepEqual({ status: late.status, late: late.late }, { status: 'late', late: true });

  const noEndService = createService('2026-09-01T10:00:00Z');
  await noEndService.publish(task({ allowLate: true }));
  await assert.rejects(() => noEndService.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '无截止时间的迟交' }), /late submissions/i);
});

test('closes a late window and applies the task coefficient to reviewed scores', async () => {
  const repository = createInMemoryTaskRepository();
  const definition = task({ dueAt: '2026-09-01T09:00:00Z', lateDueAt: '2026-09-01T11:00:00Z', onTimeCoefficient: 1, lateCoefficient: 0.8 });
  const lateService = createPersistentTaskService({ repository, now: () => new Date('2026-09-01T10:00:00Z') });
  await lateService.createForManager(definition);
  const submission = await lateService.submit({ taskId: definition.id, memberProfileId: 'member-1', content: '完成' });
  const reviewed = await lateService.reviewForManager({ ...scope, submissionId: submission.id, score: 90, memberVisibleFeedback: '已阅', reviewerUserId: scope.managerId });
  assert.equal(reviewed.rawScore, 90);
  assert.equal(reviewed.scoreCoefficient, 0.8);
  assert.equal(reviewed.score, 72);
  const closedService = createPersistentTaskService({ repository, now: () => new Date('2026-09-01T11:00:01Z') });
  await assert.rejects(() => closedService.submit({ taskId: definition.id, memberProfileId: 'member-1', content: '太晚了' }), /late window/i);
});

test('limits review actions to the task owner and exposes the result to the member', async () => {
  const service = createService();
  await service.publish(task());
  const submission = await service.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '阅读反馈' });

  await assert.rejects(
    () => service.reviewForManager({ organizationId: 'org-1', managerId: 'manager-b', submissionId: submission.id, score: 88, memberVisibleFeedback: '越权评分', reviewerUserId: 'manager-b' }),
    /managed task/i,
  );
  const reviewed = await service.reviewForManager({ ...scope, submissionId: submission.id, score: 92, memberVisibleFeedback: ' 结构清晰 ', reviewerUserId: 'manager-a' });

  assert.deepEqual(
    { status: reviewed.status, score: reviewed.score, feedback: reviewed.memberVisibleFeedback, reviewer: reviewed.reviewerUserId },
    { status: 'reviewed', score: 92, feedback: '结构清晰', reviewer: 'manager-a' },
  );
  const [memberTask] = await service.listForMember({ memberProfileId: 'member-1' });
  assert.deepEqual(
    { status: memberTask.status, score: memberTask.score, feedback: memberTask.memberVisibleFeedback },
    { status: 'reviewed', score: 92, feedback: '结构清晰' },
  );
});

test('rejects an invalid score or blank member-visible feedback', async () => {
  const service = createService();
  await service.publish(task());
  const submission = await service.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '阅读反馈' });

  await assert.rejects(
    () => service.reviewForManager({ ...scope, submissionId: submission.id, score: 101, memberVisibleFeedback: '评语', reviewerUserId: 'manager-a' }),
    /between 0 and 100/i,
  );
  await assert.rejects(
    () => service.returnForReworkForManager({ ...scope, submissionId: submission.id, memberVisibleFeedback: '   ', reviewerUserId: 'manager-a' }),
    /feedback is required/i,
  );
});

test('returns work for re-submission and lists submissions only in the administrator workspace', async () => {
  const service = createService();
  await service.publish(task());
  await service.publish(task({ id: 'task-b', managerId: 'manager-b' }));
  const mine = await service.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '初稿' });
  await service.submit({ taskId: 'task-b', memberProfileId: 'member-1', content: '其他管理员任务' });

  const returned = await service.returnForReworkForManager({ ...scope, submissionId: mine.id, memberVisibleFeedback: ' 请补充来源 ', reviewerUserId: 'manager-a' });

  assert.equal(returned.status, 'returned');
  assert.equal(returned.memberVisibleFeedback, '请补充来源');
  assert.deepEqual((await service.listForManager(scope)).map((item) => item.id), [mine.id]);
});

test('creates, lists, updates, and deletes task definitions only in the administrator workspace', async () => {
  const service = createService();
  await service.createForManager(task());
  await service.createForManager(task({ id: 'task-b', managerId: 'manager-b', name: '其他管理员任务' }));

  assert.deepEqual((await service.listTasksForManager(scope)).map((item) => item.id), ['task-a']);
  await assert.rejects(
    () => service.updateForManager({ organizationId: 'org-1', managerId: 'manager-b', taskId: 'task-a', changes: { name: '越权修改' } }),
    /managed task/i,
  );

  const updated = await service.updateForManager({ ...scope, taskId: 'task-a', changes: { name: '阅读反馈（修订）' } });
  assert.equal(updated.name, '阅读反馈（修订）');
  await assert.rejects(
    () => service.deleteForManager({ organizationId: 'org-1', managerId: 'manager-b', taskId: 'task-a' }),
    /managed task/i,
  );
  assert.equal(await service.deleteForManager({ ...scope, taskId: 'task-a' }), true);
  assert.deepEqual(await service.listTasksForManager(scope), []);
});

test('task guidance reaches members and submitted tasks keep their records', async () => {
  const service = createService();
  await service.createForManager(task());
  await service.updateForManager({ ...scope, taskId: 'task-a', changes: { guidance: '请根据反馈修改实验报告。' } });
  assert.equal((await service.listForMember({ memberProfileId: 'member-1' }))[0].guidance, '请根据反馈修改实验报告。');
  await service.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '初稿' });
  await assert.rejects(() => service.deleteForManager({ ...scope, taskId: 'task-a' }), /已有人员提交/);
  assert.equal((await service.listTasksForManager(scope)).length, 1);
});
