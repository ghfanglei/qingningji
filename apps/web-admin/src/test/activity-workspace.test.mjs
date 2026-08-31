import assert from 'node:assert/strict';
import test from 'node:test';

import { createActivityWorkspaceGateway } from '../services/activity-workspace.ts';

test('maps activity actions without forwarding browser-controlled workspace fields', async () => {
  const calls = [];
  const gateway = createActivityWorkspaceGateway(async (command, input) => {
    calls.push({ command, input });
    return [];
  });
  const activity = { id: 'activity-1', name: '每周主题活动', startAt: '2026-09-01T08:00:00Z', endAt: '2026-09-01T09:35:00Z', location: 'A201', groupName: '秋季成员', deviceId: 'beacon-1', participants: [], organizationId: 'org-2', managerId: 'admin-b' };

  await gateway.create(activity);
  await gateway.list();
  await gateway.listAttendance('activity-1');

  assert.deepEqual(calls, [
    { command: 'activity.create', input: { id: 'activity-1', name: '每周主题活动', startAt: '2026-09-01T08:00:00Z', endAt: '2026-09-01T09:35:00Z', location: 'A201', groupName: '秋季成员', deviceId: 'beacon-1', participants: [] } },
    { command: 'activity.list', input: {} },
    { command: 'activity.attendance', input: { activityId: 'activity-1' } },
  ]);
});
