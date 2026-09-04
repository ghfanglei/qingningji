import assert from 'node:assert/strict';
import test from 'node:test';

import { createAttendanceManagerCommandHandler } from '../src/persistent-manager-command-handler.ts';
import { createPersistentAttendanceService } from '../src/persistent-service.ts';
import { createInMemoryAttendanceRepository } from '../src/repository.ts';

const now = () => new Date('2026-08-31T08:00:00Z');
const grants = [{ userId: 'admin-a', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: ['activity.manage', 'attendance.manage'] }];

test('creates and reads activities only in the authenticated administrator workspace', async () => {
  const service = createPersistentAttendanceService({ repository: createInMemoryAttendanceRepository() });
  const handler = createAttendanceManagerCommandHandler({ service, now });
  const context = { userId: 'admin-a', organizationId: 'org-1', grants };

  const created = await handler.handle({
    context,
    command: 'activity.create',
    input: {
      organizationId: 'org-2', managerId: 'admin-b', id: 'activity-1', name: '每周主题活动', startAt: '2026-09-01T08:00:00Z', endAt: '2026-09-01T09:35:00Z', location: 'A201', groupName: '秋季成员', deviceId: 'beacon-1',
      participants: [{ memberProfileId: 'member-1', memberName: '林青', memberNo: '20260001', groupName: '秋季成员' }],
    },
  });
  const activities = await handler.handle({ context, command: 'activity.list', input: { managerId: 'admin-b' } });
  const attendance = await handler.handle({ context, command: 'activity.attendance', input: { activityId: 'activity-1', managerId: 'admin-b' } });

  assert.deepEqual({ organizationId: created.activity.organizationId, managerId: created.activity.managerId, status: created.activity.status, deviceId: created.activity.deviceId }, { organizationId: 'org-1', managerId: 'admin-a', status: 'published', deviceId: 'beacon-1' });
  assert.deepEqual(activities.map((item) => item.id), ['activity-1']);
  assert.deepEqual(attendance.map((item) => ({ memberName: item.memberName, status: item.status })), [{ memberName: '林青', status: 'pending' }]);
});

test('rejects invalid schedules, duplicate participants, and missing permissions', async () => {
  const service = createPersistentAttendanceService({ repository: createInMemoryAttendanceRepository() });
  const handler = createAttendanceManagerCommandHandler({ service, now });
  const context = { userId: 'admin-a', organizationId: 'org-1', grants };
  const base = { id: 'activity-1', name: '活动', startAt: '2026-09-01T09:00:00Z', endAt: '2026-09-01T08:00:00Z', location: 'A201', groupName: '秋季成员', participants: [] };

  await assert.rejects(() => handler.handle({ context, command: 'activity.create', input: base }), /end time/i);
  await assert.rejects(() => handler.handle({ context, command: 'activity.create', input: { ...base, endAt: '2026-09-01T10:00:00Z', participants: [{ memberProfileId: 'member-1', memberName: '林青', memberNo: '1', groupName: '秋季成员' }, { memberProfileId: 'member-1', memberName: '林青', memberNo: '1', groupName: '秋季成员' }] } }), /duplicate participant/i);
  await assert.rejects(
    () => handler.handle({ context: { userId: 'member-a', organizationId: 'org-1', grants: [{ ...grants[0], userId: 'member-a', role: 'member', permissionCodes: [] }] }, command: 'activity.list', input: {} }),
    /permission/i,
  );
});

test('updates and deletes an activity only inside the authenticated administrator workspace', async () => {
  const service = createPersistentAttendanceService({ repository: createInMemoryAttendanceRepository() });
  const handler = createAttendanceManagerCommandHandler({ service, now });
  const context = { userId: 'admin-a', organizationId: 'org-1', grants };
  const activity = {
    id: 'activity-1', name: '原活动', startAt: '2026-09-01T08:00:00Z', endAt: '2026-09-01T09:35:00Z', location: 'A201', groupName: '秋季成员', entryMode: 'guest',
    participants: [{ memberProfileId: 'member-1', memberName: '林青', memberNo: '20260001', groupName: '秋季成员' }],
  };
  await handler.handle({ context, command: 'activity.create', input: activity });

  const updated = await handler.handle({
    context,
    command: 'activity.update',
    input: {
      ...activity, entryMode: undefined, activityId: 'activity-1', id: 'forged-id', name: '调整后的活动', location: 'A202', organizationId: 'org-2', managerId: 'admin-b',
      participants: [{ memberProfileId: 'member-2', memberName: '周柠', memberNo: '20260002', groupName: '秋季成员' }],
    },
  });
  const recordsAfterUpdate = await handler.handle({ context, command: 'activity.attendance', input: { activityId: 'activity-1' } });

  assert.deepEqual({ id: updated.activity.id, name: updated.activity.name, location: updated.activity.location, managerId: updated.activity.managerId, entryMode: updated.activity.entryMode }, { id: 'activity-1', name: '调整后的活动', location: 'A202', managerId: 'admin-a', entryMode: 'guest' });
  assert.deepEqual(recordsAfterUpdate.map((record) => record.memberProfileId), ['member-2']);

  assert.deepEqual(await handler.handle({ context, command: 'activity.delete', input: { activityId: 'activity-1', managerId: 'admin-b' } }), { deleted: true });
  assert.deepEqual(await handler.handle({ context, command: 'activity.list', input: {} }), []);
  assert.deepEqual(await handler.handle({ context, command: 'activity.attendance', input: { activityId: 'activity-1' } }), []);
  await assert.rejects(() => handler.handle({ context, command: 'activity.update', input: { ...activity, activityId: 'missing' } }), /not found/i);
});
