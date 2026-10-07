import assert from 'node:assert/strict';
import test from 'node:test';

import { createTaskService } from '../src/index.ts';

test('creates versions for an eligible member and flags permitted late submissions', () => {
  const service = createTaskService({ now: () => '2026-09-01T10:00:00Z' });
  const task = service.publish({ id: 'task-1', organizationId: 'org-1', dueAt: '2026-09-01T09:00:00Z', allowLate: true, participantIds: ['member-1'] });
  const submission = service.submit({ taskId: task.id, memberProfileId: 'member-1', content: '我的链接' });
  assert.equal(submission.version, 1);
  assert.equal(submission.late, true);
});

test('rejects submissions from people outside the published participant snapshot', () => {
  const service = createTaskService({ now: () => '2026-09-01T08:00:00Z' });
  service.publish({ id: 'task-1', organizationId: 'org-1', dueAt: '2026-09-01T09:00:00Z', allowLate: false, participantIds: ['member-1'] });
  assert.throws(() => service.submit({ taskId: 'task-1', memberProfileId: 'member-2', content: '我的链接' }), /participant/i);
});

test('returns a submission with member-visible feedback and allows a new version', () => {
  const service = createTaskService({ now: () => '2026-09-01T08:00:00Z' });
  service.publish({ id: 'task-1', organizationId: 'org-1', dueAt: '2026-09-01T09:00:00Z', allowLate: false, participantIds: ['member-1'] });
  const first = service.submit({ taskId: 'task-1', memberProfileId: 'member-1', content: '初稿' });
  const returned = service.returnForRework({ submissionId: first.id, memberVisibleFeedback: '请补充来源', reviewerUserId: 'admin-1' });
  const second = service.submit({ taskId: 'task-1', memberProfileId: 'member-1', content: '修改稿' });
  assert.equal(returned.status, 'returned');
  assert.equal(returned.memberVisibleFeedback, '请补充来源');
  assert.equal(second.version, 2);
});

test('records an administrator score and feedback that the member can see', () => {
  const service = createTaskService({ now: () => '2026-09-01T08:00:00Z' });
  service.publish({ id: 'task-1', organizationId: 'org-1', dueAt: '2026-09-01T09:00:00Z', allowLate: false, participantIds: ['member-1'] });
  const submission = service.submit({ taskId: 'task-1', memberProfileId: 'member-1', content: '阅读反馈' });

  const reviewed = service.review({ submissionId: submission.id, score: 92, memberVisibleFeedback: '观点清晰，可继续补充案例。', reviewerUserId: 'admin-1' });

  assert.equal(reviewed.status, 'reviewed');
  assert.equal(reviewed.score, 92);
  assert.equal(reviewed.memberVisibleFeedback, '观点清晰，可继续补充案例。');
  assert.equal(reviewed.reviewerUserId, 'admin-1');
});

test('rejects an out-of-range task review score', () => {
  const service = createTaskService({ now: () => '2026-09-01T08:00:00Z' });
  service.publish({ id: 'task-1', organizationId: 'org-1', dueAt: '2026-09-01T09:00:00Z', allowLate: false, participantIds: ['member-1'] });
  const submission = service.submit({ taskId: 'task-1', memberProfileId: 'member-1', content: '阅读反馈' });

  assert.throws(
    () => service.review({ submissionId: submission.id, score: 101, memberVisibleFeedback: '评语', reviewerUserId: 'admin-1' }),
    /between 0 and 100/i,
  );
});

test('shows a member only their latest submission status, feedback, score, and attachments', () => {
  const service = createTaskService({ now: () => '2026-09-01T08:00:00Z' });
  service.publish({ id: 'task-1', organizationId: 'org-1', name: '本周阅读反馈', description: '提炼三条核心观点。', fileTypes: 'PDF、Word', maxFileSizeMb: 20, dueAt: '2026-09-01T09:00:00Z', allowLate: false, participantIds: ['member-1', 'member-2'] });
  const first = service.submit({ taskId: 'task-1', memberProfileId: 'member-1', content: '初稿', fileIds: ['cloud://draft.pdf'] });
  service.returnForRework({ submissionId: first.id, memberVisibleFeedback: '请补充案例', reviewerUserId: 'admin-1' });
  const latest = service.submit({ taskId: 'task-1', memberProfileId: 'member-1', content: '修改稿', fileIds: ['cloud://final.pdf'] });
  service.review({ submissionId: latest.id, score: 92, memberVisibleFeedback: '结构清晰', reviewerUserId: 'admin-1' });

  assert.deepEqual(service.listForMember({ memberProfileId: 'member-1' }), [{
    taskId: 'task-1', name: '本周阅读反馈', description: '提炼三条核心观点。', dueAt: '2026-09-01T09:00:00Z', fileTypes: 'PDF、Word', maxFileSizeMb: 20, submissionId: latest.id, content: '修改稿', fileIds: ['cloud://final.pdf'], version: 2, status: 'reviewed', score: 92, memberVisibleFeedback: '结构清晰', late: false,
  }]);
});
