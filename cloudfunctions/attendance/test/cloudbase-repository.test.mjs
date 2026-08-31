import assert from 'node:assert/strict';
import test from 'node:test';

import { createCloudBaseAttendanceRepository } from '../src/cloudbase-repository.ts';
import { createMemoryCloudDatabase } from '../../task/test/support/memory-cloud-database.mjs';

const activity = {
  id: 'activity-1', organizationId: 'org-1', managerId: 'admin-a', name: '每周主题活动', startAt: '2026-09-01T08:00:00Z', endAt: '2026-09-01T09:35:00Z', location: 'A201', groupName: '秋季成员', status: 'published',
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
