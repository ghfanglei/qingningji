import assert from 'node:assert/strict';
import test from 'node:test';

import { createTaskManagerCommandHandler } from '../src/manager-command-handler.ts';
import { createTaskService } from '../src/index.ts';

const now = () => new Date('2026-09-01T08:00:00Z');
const grants = [{ userId: 'admin-a', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: ['task.manage'] }];

test('limits an administrator to submissions for their own managed tasks', () => {
  const service = createTaskService({ now: () => now().toISOString() });
  service.publish({ id: 'task-a', organizationId: 'org-1', managerId: 'admin-a', dueAt: '2026-09-02T09:00:00Z', allowLate: false, participantIds: ['member-1'] });
  service.publish({ id: 'task-b', organizationId: 'org-1', managerId: 'admin-b', dueAt: '2026-09-02T09:00:00Z', allowLate: false, participantIds: ['member-1'] });
  const mine = service.submit({ taskId: 'task-a', memberProfileId: 'member-1', content: '我的任务' });
  const other = service.submit({ taskId: 'task-b', memberProfileId: 'member-1', content: '其他任务' });
  const handler = createTaskManagerCommandHandler({ service, now });
  const context = { userId: 'admin-a', organizationId: 'org-1', grants };

  const submissions = handler.handle({ context, command: 'task.submissions', input: { managerId: 'admin-b' } });
  const reviewed = handler.handle({ context, command: 'task.review', input: { submissionId: mine.id, score: 92, memberVisibleFeedback: '结构清晰', reviewerUserId: 'admin-b' } });

  assert.deepEqual(submissions.map(item => item.id), [mine.id]);
  assert.equal(reviewed.reviewerUserId, 'admin-a');
  assert.throws(() => handler.handle({ context, command: 'task.review', input: { submissionId: other.id, score: 88, memberVisibleFeedback: '越权评分' } }), /managed task/i);
});
