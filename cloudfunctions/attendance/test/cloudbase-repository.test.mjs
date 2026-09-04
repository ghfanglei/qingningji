import assert from 'node:assert/strict';
import test from 'node:test';

import { createCloudBaseAttendanceRepository } from '../src/cloudbase-repository.ts';
import { createMemoryCloudDatabase } from '../../task/test/support/memory-cloud-database.mjs';

const activity = {
  id: 'activity-1', organizationId: 'org-1', managerId: 'admin-a', name: '每周主题活动', startAt: '2026-09-01T08:00:00Z', endAt: '2026-09-01T09:35:00Z', location: 'A201', groupName: '秋季成员', entryMode: 'roster', status: 'published',
};
const participants = [
  { memberProfileId: 'member-1', memberName: '林青', memberNo: '20260001', groupName: '秋季成员' },
  { memberProfileId: 'member-2', memberName: '周柠', memberNo: '20260002', groupName: '秋季成员' },
];

test('writes the activity and attendance snapshot in a CloudBase transaction', async () => {
  const database = createMemoryCloudDatabase();
  const repository = createCloudBaseAttendanceRepository({ database, now: () => new Date('2026-08-31T08:00:00Z') });

  await repository.publishRosterActivity({ activity, participants });

  assert.deepEqual((await repository.listActivities({ organizationId: 'org-1', managerId: 'admin-a' })).map((item) => item.id), ['activity-1']);
  const records = await repository.listAttendanceRecords({ organizationId: 'org-1', managerId: 'admin-a', activityId: 'activity-1' });
  assert.deepEqual(records.map((record) => ({ id: record.id, status: record.status, memberName: record.memberName })), [
    { id: 'activity-1:member-1', status: 'pending', memberName: '林青' },
    { id: 'activity-1:member-2', status: 'pending', memberName: '周柠' },
  ]);
  assert.deepEqual(await repository.listAttendanceRecords({ organizationId: 'org-1', managerId: 'admin-b', activityId: 'activity-1' }), []);
});

test('preserves completed and guest attendance when an activity roster is edited', async () => {
  const database = createMemoryCloudDatabase();
  const repository = createCloudBaseAttendanceRepository({ database, now: () => new Date('2026-08-31T08:00:00Z') });
  await repository.publishRosterActivity({ activity, participants: [participants[0]] });
  await database.collection('attendanceRecords').doc('activity-1%3Amember-1').set({ data: {
    id: 'activity-1:member-1', activityId: 'activity-1', organizationId: 'org-1', managerId: 'admin-a',
    activityName: activity.name, activityDate: '2026-09-01', location: 'A201', groupName: '秋季成员',
    memberProfileId: 'member-1', memberName: '林青', memberNo: '20260001', participantType: 'member',
    status: 'checked_in', checkedAt: '2026-09-01T08:05:00Z', method: 'qrcode',
  } });
  await database.collection('attendanceRecords').doc('guest-record').set({ data: {
    id: 'guest-record', activityId: 'activity-1', organizationId: 'org-1', managerId: 'admin-a',
    activityName: activity.name, activityDate: '2026-09-01', location: 'A201', groupName: '秋季成员',
    memberProfileId: '', memberName: '临时访客', memberNo: '', participantType: 'guest', unit: '社区居民',
    userId: 'user-guest', status: 'checked_in', checkedAt: '2026-09-01T08:06:00Z', method: 'qrcode',
  } });

  await repository.publishRosterActivity({
    activity: { ...activity, location: 'A202' },
    participants,
  });

  const records = await repository.listAttendanceRecords({ organizationId: 'org-1', managerId: 'admin-a', activityId: 'activity-1' });
  assert.deepEqual(records.map((record) => ({ id: record.id, status: record.status, location: record.location, unit: record.unit })), [
    { id: 'guest-record', status: 'checked_in', location: 'A202', unit: '社区居民' },
    { id: 'activity-1:member-1', status: 'checked_in', location: 'A202', unit: undefined },
    { id: 'activity-1:member-2', status: 'pending', location: 'A202', unit: undefined },
  ]);
});

test('rejects a CloudBase activity workspace ownership change', async () => {
  const database = createMemoryCloudDatabase();
  const repository = createCloudBaseAttendanceRepository({ database });
  await repository.publishRosterActivity({ activity, participants: [] });

  await assert.rejects(
    () => repository.publishRosterActivity({ activity: { ...activity, managerId: 'admin-b' }, participants: [] }),
    /workspace/i,
  );
});

test('deletes a CloudBase activity and its attendance snapshot within manager scope', async () => {
  const database = createMemoryCloudDatabase();
  const repository = createCloudBaseAttendanceRepository({ database });
  await repository.publishRosterActivity({ activity, participants });

  assert.deepEqual(await repository.findActivity({ organizationId: 'org-1', managerId: 'admin-a', activityId: 'activity-1' }), activity);
  assert.equal(await repository.deleteActivity({ organizationId: 'org-1', managerId: 'admin-b', activityId: 'activity-1' }), false);
  assert.equal(await repository.deleteActivity({ organizationId: 'org-1', managerId: 'admin-a', activityId: 'activity-1' }), true);
  assert.deepEqual(await repository.listActivities({ organizationId: 'org-1', managerId: 'admin-a' }), []);
  assert.deepEqual(await repository.listAttendanceRecords({ organizationId: 'org-1', managerId: 'admin-a', activityId: 'activity-1' }), []);
});
