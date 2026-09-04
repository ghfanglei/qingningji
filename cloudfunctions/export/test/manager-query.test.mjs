import assert from 'node:assert/strict';
import test from 'node:test';

import { createExportCommandHandler } from '../src/command-handler.ts';
import { createManagerExportQueryService } from '../src/manager-query.ts';

const now = () => new Date('2026-09-01T08:00:00Z');
const grants = [{
  userId: 'admin-a',
  organizationId: 'org-1',
  role: 'admin',
  status: 'active',
  effectiveFrom: '2026-08-01',
  permissionCodes: ['export.manage'],
}];

test('derives every export scope from the authenticated administrator', async () => {
  const scopes = [];
  const service = createManagerExportQueryService({
    now,
    sources: {
      async listMembers(scope) {
        scopes.push(scope);
        return [{ id: 'member-1', name: '林青', memberNo: '20260001', groups: ['秋季成员'] }];
      },
      async listTasks(scope) {
        scopes.push(scope);
        return [{ id: 'task-1', name: '阅读反馈', dueAt: '2026-09-08T08:00:00Z', allowLate: true, participantIds: ['member-1'] }];
      },
      async listSubmissions(scope) {
        scopes.push(scope);
        return [{ id: 'submission-1', taskId: 'task-1', memberProfileId: 'member-1', version: 1, status: 'reviewed', submittedAt: '2026-09-07T08:00:00Z', fileIds: ['file-1'], score: 92, memberVisibleFeedback: '结构清晰' }];
      },
      async listAttendance(scope, activityId) {
        scopes.push(scope);
        assert.equal(activityId, 'activity-1');
        return [{ activityName: '每周主题活动', activityDate: '2026-09-01', location: 'A201', groupName: '秋季成员', memberName: '临时访客', memberNo: '', unit: '社区居民', participantType: 'guest', status: 'checked_in', checkedAt: '2026-09-01T07:52:00Z', method: 'qrcode' }];
      },
    },
  });
  const handler = createExportCommandHandler({ service, now });
  const context = { userId: 'admin-a', organizationId: 'org-1', grants };

  const members = await handler.handle({
    context,
    command: 'export.query',
    input: { kind: 'members', managerId: 'admin-b', organizationId: 'org-2' },
  });
  const tasks = await handler.handle({ context, command: 'export.query', input: { kind: 'tasks', managerId: 'admin-b' } });
  const submissions = await handler.handle({ context, command: 'export.query', input: { kind: 'submissions', managerId: 'admin-b' } });
  const attendance = await handler.handle({ context, command: 'export.query', input: { kind: 'attendance', activityId: 'activity-1', managerId: 'admin-b' } });

  assert.deepEqual(scopes, [
    { organizationId: 'org-1', managerId: 'admin-a' },
    { organizationId: 'org-1', managerId: 'admin-a' },
    { organizationId: 'org-1', managerId: 'admin-a' },
    { organizationId: 'org-1', managerId: 'admin-a' },
  ]);
  assert.deepEqual(members.columns.map((column) => column.label), ['姓名', '成员编号', '所属群组']);
  assert.deepEqual(members.rows, [{ name: '林青', memberNo: '20260001', groups: '秋季成员' }]);
  assert.deepEqual(tasks.rows, [{ name: '阅读反馈', dueAt: '2026-09-08T08:00:00Z', allowLate: '允许', fileTypes: '', maxFileSizeMb: '' }]);
  assert.deepEqual(submissions.rows, [{ taskId: 'task-1', memberProfileId: 'member-1', version: 1, status: 'reviewed', submittedAt: '2026-09-07T08:00:00Z', score: 92, feedback: '结构清晰', fileIds: 'file-1' }]);
  assert.deepEqual(attendance.rows, [{ activityName: '每周主题活动', activityDate: '2026-09-01', location: 'A201', groupName: '秋季成员', memberName: '临时访客', memberNo: '', unit: '社区居民', participantType: 'guest', status: 'checked_in', checkedAt: '2026-09-01T07:52:00Z', method: 'qrcode' }]);
  assert.equal(members.generatedAt, '2026-09-01T08:00:00.000Z');
});

test('requires export permission and rejects unsupported export kinds', async () => {
  const service = createManagerExportQueryService({
    now,
    sources: {
      async listMembers() { return []; },
      async listTasks() { return []; },
      async listSubmissions() { return []; },
      async listAttendance() { return []; },
    },
  });
  const handler = createExportCommandHandler({ service, now });

  await assert.rejects(
    () => handler.handle({
      context: { userId: 'member-a', organizationId: 'org-1', grants: [{ ...grants[0], userId: 'member-a', role: 'member', permissionCodes: [] }] },
      command: 'export.query',
      input: { kind: 'members' },
    }),
    /permission/i,
  );
  await assert.rejects(
    () => handler.handle({ context: { userId: 'admin-a', organizationId: 'org-1', grants }, command: 'export.query', input: { kind: 'unknown' } }),
    /not supported/i,
  );
  await assert.rejects(
    () => handler.handle({ context: { userId: 'admin-a', organizationId: 'org-1', grants }, command: 'export.query', input: { kind: 'attendance' } }),
    /activityId is required/i,
  );
});
