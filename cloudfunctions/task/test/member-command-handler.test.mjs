import assert from 'node:assert/strict';
import test from 'node:test';

import { createTaskMemberCommandHandler } from '../src/member-command-handler.ts';
import { createTaskService } from '../src/index.ts';

const now = () => new Date('2026-09-01T08:00:00Z');
const grants = [{ userId: 'user-1', organizationId: 'org-1', role: 'member', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: [] }];

test('uses the authenticated member profile when submitting and listing tasks', () => {
  const service = createTaskService({ now: () => now().toISOString() });
  service.publish({ id: 'task-1', organizationId: 'org-1', dueAt: '2026-09-02T09:00:00Z', allowLate: false, participantIds: ['member-1', 'member-2'] });
  const handler = createTaskMemberCommandHandler({ service, now });
  const context = { userId: 'user-1', organizationId: 'org-1', memberProfileId: 'member-1', grants };

  const submitted = handler.handle({ context, command: 'task.submit', input: { taskId: 'task-1', content: '我的反馈', link: 'https://example.com/work', fileIds: ['cloud://feedback.pdf'], memberProfileId: 'member-2' } });
  const listed = handler.handle({ context, command: 'task.mine', input: { memberProfileId: 'member-2' } });

  assert.equal(submitted.memberProfileId, 'member-1');
  assert.equal(submitted.link, 'https://example.com/work');
  assert.deepEqual(listed.map(item => item.submissionId), [submitted.id]);
});

test('rejects member task commands without an active organization authorization', () => {
  const service = createTaskService({ now: () => now().toISOString() });
  const handler = createTaskMemberCommandHandler({ service, now });

  assert.throws(() => handler.handle({ context: { userId: 'user-1', organizationId: 'org-1', memberProfileId: 'member-1', grants: [] }, command: 'task.mine', input: {} }), /authorization/i);
});
