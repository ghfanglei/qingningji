import assert from 'node:assert/strict';
import test from 'node:test';

import { createInMemoryAttendanceRepository } from '../src/repository.ts';

const activity = {
  id: 'activity-1', organizationId: 'org-1', managerId: 'admin-a', name: '每周主题活动', startAt: '2026-09-01T08:00:00Z', endAt: '2026-09-01T09:35:00Z', location: 'A201', groupName: '秋季成员', status: 'published',
};
const participants = [
  { memberProfileId: 'member-1', memberName: '林青', memberNo: '20260001', groupName: '秋季成员' },
  { memberProfileId: 'member-2', memberName: '周柠', memberNo: '20260002', groupName: '秋季成员' },
];

test('publishes a roster activity with one pending attendance snapshot per member', async () => {
  const repository = createInMemoryAttendanceRepository();

  const published = await repository.publishRosterActivity({ activity, participants });

  assert.equal(published.records.length, 2);
  assert.deepEqual(published.records[0], {
    id: 'activity-1:member-1', activityId: 'activity-1', organizationId: 'org-1', managerId: 'admin-a', activityName: '每周主题活动', activityDate: '2026-09-01', location: 'A201', groupName: '秋季成员', memberProfileId: 'member-1', memberName: '林青', memberNo: '20260001', status: 'pending',
  });
  assert.deepEqual((await repository.listActivities({ organizationId: 'org-1', managerId: 'admin-a' })).map((item) => item.id), ['activity-1']);
  assert.equal((await repository.listAttendanceRecords({ organizationId: 'org-1', managerId: 'admin-a', activityId: 'activity-1' })).length, 2);
  assert.deepEqual(await repository.listAttendanceRecords({ organizationId: 'org-1', managerId: 'admin-b', activityId: 'activity-1' }), []);
});

test('does not let an existing activity move to another administrator workspace', async () => {
  const repository = createInMemoryAttendanceRepository();
  await repository.publishRosterActivity({ activity, participants: [] });

  await assert.rejects(
    () => repository.publishRosterActivity({ activity: { ...activity, managerId: 'admin-b' }, participants: [] }),
    /workspace/i,
  );
});
