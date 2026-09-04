import assert from 'node:assert/strict';
import test from 'node:test';

import { createAttendanceCloudFunction } from '../src/cloud-function-entry.ts';
import { createMemoryCloudDatabase } from '../../task/test/support/memory-cloud-database.mjs';

async function seed(database, collection, id, data) {
  await database.collection(collection).doc(id).set({ data: { id, ...data } });
}

test('uses trusted WeChat context for administrator activity commands', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'users', 'manager-a', { openId: 'manager-open-id', status: 'active' });
  await seed(database, 'roleGrants', 'manager-grant', {
    userId: 'manager-a', organizationId: 'org-1', role: 'admin', status: 'active', startAt: '2026-08-01', permissionCodes: ['activity.manage', 'attendance.manage'],
  });
  const initCalls = [];
  const cloud = {
    DYNAMIC_CURRENT_ENV: Symbol('current-environment'),
    init(options) { initCalls.push(options); },
    database() { return database; },
    getWXContext() { return { OPENID: 'manager-open-id' }; },
  };
  const main = createAttendanceCloudFunction({ cloud, now: () => new Date('2026-08-31T08:00:00Z') });

  const created = await main({
    openId: 'forged-open-id', managerId: 'manager-b', organizationId: 'org-1', command: 'activity.create',
    id: 'activity-1', name: '每周主题活动', startAt: '2026-09-01T08:00:00Z', endAt: '2026-09-01T09:35:00Z', location: 'A201', groupName: '秋季成员', deviceId: 'beacon-1',
    participants: [{ memberProfileId: 'member-1', memberName: '林青', memberNo: '20260001', groupName: '秋季成员' }],
  });
  const activities = await main({ organizationId: 'org-1', command: 'activity.list' });
  const records = await main({ organizationId: 'org-1', command: 'activity.attendance', input: { activityId: 'activity-1', managerId: 'manager-b' } });

  assert.deepEqual({ organizationId: created.activity.organizationId, managerId: created.activity.managerId }, { organizationId: 'org-1', managerId: 'manager-a' });
  assert.deepEqual(activities.map((activity) => activity.id), ['activity-1']);
  assert.deepEqual(records.map((record) => record.status), ['pending']);
  assert.deepEqual(initCalls, [{ env: cloud.DYNAMIC_CURRENT_ENV }]);
});

test('rejects missing trusted identity, commands, and malformed input', async () => {
  const database = createMemoryCloudDatabase();
  const cloud = { init() {}, database: () => database, getWXContext: () => ({}) };
  const main = createAttendanceCloudFunction({ cloud });

  await assert.rejects(() => main({ openId: 'forged-open-id', command: 'activity.list' }), /WeChat identity/i);

  const trusted = createAttendanceCloudFunction({ cloud: { ...cloud, getWXContext: () => ({ OPENID: 'trusted-open-id' }) } });
  await assert.rejects(() => trusted({}), /command is required/i);
  await assert.rejects(() => trusted({ command: 'activity.list', input: [] }), /input must be an object/i);
});

test('returns a public activity entry context without administrator permissions', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'activities', 'activity-1', {
    organizationId: 'org-1',
    managerId: 'manager-a',
    name: '青柠开放日',
    startAt: '2026-09-03T08:00:00Z',
    endAt: '2026-09-03T10:00:00Z',
    location: '一楼大厅',
    entryMode: 'guest',
    status: 'published',
  });
  const cloud = {
    init() {},
    database: () => database,
    getWXContext: () => ({ OPENID: 'visitor-open-id' }),
  };
  const main = createAttendanceCloudFunction({ cloud });

  assert.deepEqual(
    await main({
      command: 'attendance.entry-context',
      organizationId: 'org-1',
      activityId: 'activity-1',
      entryMode: 'roster',
      managerId: 'forged-manager',
    }),
    {
      organizationId: 'org-1',
      activityId: 'activity-1',
      name: '青柠开放日',
      startAt: '2026-09-03T08:00:00Z',
      endAt: '2026-09-03T10:00:00Z',
      location: '一楼大厅',
      entryMode: 'guest',
      status: 'published',
    },
  );

  await assert.rejects(
    () => main({ command: 'attendance.entry-context', organizationId: 'org-1', activityId: 'missing' }),
    /activity.*not found/i,
  );
});

test('returns unique active iBeacon UUIDs for foreground discovery', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'devices', 'device-1', { status: 'active', uuid: 'uuid-a', major: 100, minor: 1 });
  await seed(database, 'devices', 'device-2', { status: 'active', uuid: 'UUID-A', major: 100, minor: 2 });
  await seed(database, 'devices', 'device-3', { status: 'disabled', uuid: 'UUID-B', major: 100, minor: 3 });
  const main = createAttendanceCloudFunction({ cloud: {
    init() {}, database: () => database, getWXContext: () => ({ OPENID: 'visitor-open-id' }),
  } });

  assert.deepEqual(await main({ command: 'attendance.beacon-discovery-config' }), { uuids: ['UUID-A'] });
});

test('resolves a full iBeacon identity to the single current activity', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'devices', 'device-1', { id: 'device-1', organizationId: 'org-1', status: 'active', uuid: 'UUID-A', major: 100, minor: 1 });
  await seed(database, 'activities', 'activity-1', {
    organizationId: 'org-1', managerId: 'manager-a', deviceId: 'device-1', name: '青柠开放日',
    startAt: '2026-09-04T08:00:00Z', endAt: '2026-09-04T10:00:00Z', location: '一楼大厅', entryMode: 'guest', status: 'published',
  });
  const main = createAttendanceCloudFunction({
    cloud: { init() {}, database: () => database, getWXContext: () => ({ OPENID: 'visitor-open-id' }) },
    now: () => new Date('2026-09-04T09:00:00Z'),
  });

  assert.deepEqual(await main({ command: 'attendance.resolve-beacon', uuid: 'uuid-a', major: 100, minor: 1 }), {
    organizationId: 'org-1', activityId: 'activity-1', name: '青柠开放日', startAt: '2026-09-04T08:00:00Z',
    endAt: '2026-09-04T10:00:00Z', location: '一楼大厅', entryMode: 'guest', status: 'published',
  });
  await assert.rejects(() => main({ command: 'attendance.resolve-beacon', uuid: 'UUID-A' }), /complete beacon identity/i);
  await assert.rejects(() => main({ command: 'attendance.resolve-beacon', uuid: 'UUID-A', major: -1, minor: 1 }), /complete beacon identity/i);
  await assert.rejects(() => main({ command: 'attendance.resolve-beacon', uuid: 'UUID-A', major: 100, minor: 65536 }), /complete beacon identity/i);
  await assert.rejects(() => main({ command: 'attendance.resolve-beacon', uuid: 'UUID-A', major: 100, minor: 2 }), /device.*not found/i);
});

test('does not resolve an activity outside its time range', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'devices', 'device-1', { id: 'device-1', organizationId: 'org-1', status: 'active', uuid: 'UUID-A', major: 100, minor: 1 });
  await seed(database, 'activities', 'activity-1', {
    organizationId: 'org-1', managerId: 'manager-a', deviceId: 'device-1', name: '已结束活动',
    startAt: '2026-09-04T08:00:00Z', endAt: '2026-09-04T10:00:00Z', location: '一楼大厅', entryMode: 'roster', status: 'published',
  });
  const main = createAttendanceCloudFunction({
    cloud: { init() {}, database: () => database, getWXContext: () => ({ OPENID: 'visitor-open-id' }) },
    now: () => new Date('2026-09-04T10:00:01Z'),
  });

  await assert.rejects(() => main({ command: 'attendance.resolve-beacon', uuid: 'UUID-A', major: 100, minor: 1 }), /current activity.*not found/i);
});
