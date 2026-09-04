import assert from 'node:assert/strict';
import test from 'node:test';

import { createCloudBaseManagerExportSources } from '../src/cloudbase-sources.ts';
import { createMemoryCloudDatabase } from '../../task/test/support/memory-cloud-database.mjs';

async function seed(database, collection, id, data) {
  await database.collection(collection).doc(id).set({ data: { id, ...data } });
}

test('reads every page in the authenticated administrator workspace only', async () => {
  const database = createMemoryCloudDatabase();
  for (let index = 1; index <= 101; index += 1) {
    await seed(database, 'memberProfiles', `member-${index}`, {
      organizationId: 'org-1', managerId: 'admin-a', name: `成员${index}`, memberNo: String(index).padStart(4, '0'), groups: ['秋季成员'],
    });
  }
  await seed(database, 'memberProfiles', 'member-other', { organizationId: 'org-1', managerId: 'admin-b', name: '其他成员', memberNo: '9999', groups: ['其他群组'] });
  await seed(database, 'tasks', 'task-a', { organizationId: 'org-1', managerId: 'admin-a', name: '阅读反馈', dueAt: '2026-09-08T08:00:00Z', allowLate: true, participantIds: ['member-1'], fileTypes: 'PDF', maxFileSizeMb: 20 });
  await seed(database, 'tasks', 'task-b', { organizationId: 'org-1', managerId: 'admin-b', name: '其他任务', dueAt: '2026-09-08T08:00:00Z', allowLate: false, participantIds: [] });
  await seed(database, 'taskSubmissions', 'submission-a', { organizationId: 'org-1', managerId: 'admin-a', taskId: 'task-a', memberProfileId: 'member-1', version: 1, status: 'reviewed', submittedAt: '2026-09-07T08:00:00Z', score: 92, memberVisibleFeedback: '结构清晰', fileIds: ['file-1'] });
  await seed(database, 'taskSubmissions', 'submission-b', { organizationId: 'org-1', managerId: 'admin-b', taskId: 'task-b', memberProfileId: 'member-other', version: 1, status: 'submitted', submittedAt: '2026-09-07T09:00:00Z', fileIds: [] });
  await seed(database, 'attendanceRecords', 'attendance-a', { organizationId: 'org-1', managerId: 'admin-a', activityId: 'activity-1', activityName: '每周主题活动', activityDate: '2026-09-01', location: 'A201', groupName: '秋季成员', memberName: '临时访客', memberNo: '', unit: '社区居民', participantType: 'guest', status: 'checked_in', checkedAt: '2026-09-01T07:52:00Z', method: 'qrcode' });
  await seed(database, 'attendanceRecords', 'attendance-other-activity', { organizationId: 'org-1', managerId: 'admin-a', activityId: 'activity-2', activityName: '其他活动', activityDate: '2026-09-02', location: 'A202', groupName: '秋季成员', memberName: '周柠', memberNo: '20260002', status: 'absent' });
  await seed(database, 'attendanceRecords', 'attendance-other-manager', { organizationId: 'org-1', managerId: 'admin-b', activityId: 'activity-1', activityName: '其他管理员活动', activityDate: '2026-09-01', location: 'B201', groupName: '其他群组', memberName: '其他成员', memberNo: '9999', status: 'checked_in' });
  const sources = createCloudBaseManagerExportSources({ database });
  const scope = { organizationId: 'org-1', managerId: 'admin-a' };

  const members = await sources.listMembers(scope);
  const tasks = await sources.listTasks(scope);
  const submissions = await sources.listSubmissions(scope);
  const attendance = await sources.listAttendance(scope, 'activity-1');

  assert.equal(members.length, 101);
  assert.deepEqual(members[0], { id: 'member-1', name: '成员1', memberNo: '0001', groups: ['秋季成员'] });
  assert.deepEqual(tasks, [{ id: 'task-a', name: '阅读反馈', dueAt: '2026-09-08T08:00:00Z', allowLate: true, participantIds: ['member-1'], fileTypes: 'PDF', maxFileSizeMb: 20 }]);
  assert.deepEqual(submissions, [{ id: 'submission-a', taskId: 'task-a', memberProfileId: 'member-1', version: 1, status: 'reviewed', submittedAt: '2026-09-07T08:00:00Z', score: 92, memberVisibleFeedback: '结构清晰', fileIds: ['file-1'] }]);
  assert.deepEqual(attendance, [{ id: 'attendance-a', activityName: '每周主题活动', activityDate: '2026-09-01', location: 'A201', groupName: '秋季成员', memberName: '临时访客', memberNo: '', unit: '社区居民', participantType: 'guest', status: 'checked_in', checkedAt: '2026-09-01T07:52:00Z', method: 'qrcode' }]);
});
