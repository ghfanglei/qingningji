import assert from 'node:assert/strict';
import test from 'node:test';

import { createAttendanceParticipantEntry as createParticipantEntry } from '../src/participant-entry.ts';
import { createMemoryCloudDatabase } from '../../task/test/support/memory-cloud-database.mjs';

async function seed(database, collection, id, data) {
  await database.collection(collection).doc(id).set({ data: { id, ...data } });
}

async function list(database, collection, filters) {
  return (await database.collection(collection).where(filters).limit(100).get()).data;
}

async function seedActivity(database, entryMode) {
  await seed(database, 'activities', 'activity-1', {
    organizationId: 'org-1', managerId: 'manager-a', name: '青柠开放日', startAt: '2026-09-04T08:00:00Z', endAt: '2026-09-04T10:00:00Z',
    location: '一楼大厅', groupName: '开放参与', entryMode, status: 'published', deviceId: 'device-1',
  });
  await seed(database, 'devices', 'device-1', {
    organizationId: 'org-1', status: 'active', uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 1,
  });
}

const fixedNow = () => new Date('2026-09-04T08:30:00Z');
const beaconProof = { uuid: 'fda50693-a4e2-4fb1-afcf-c6eb07647825', major: 100, minor: 1 };
const createAttendanceParticipantEntry = (options) => {
  const service = createParticipantEntry(options);
  return { checkIn: (input) => service.checkIn({ ...beaconProof, ...input }) };
};

test('rejects check-in without a complete iBeacon tuple before writing data', async () => {
  for (const proof of [{}, { uuid: beaconProof.uuid }, { ...beaconProof, minor: undefined }]) {
    const database = createMemoryCloudDatabase();
    await seedActivity(database, 'guest');
    const service = createParticipantEntry({ database, now: fixedNow });

    await assert.rejects(
      () => service.checkIn({ openId: 'openid-guest', organizationId: 'org-1', activityId: 'activity-1', name: '临时访客', unit: '社区居民', memberNo: '', ...proof }),
      /iBeacon signal is required/i,
    );
    assert.deepEqual(await list(database, 'attendanceRecords', { activityId: 'activity-1' }), []);
    assert.deepEqual(await list(database, 'users', { openId: 'openid-guest' }), []);
  }
});

test('rejects a wrong, disabled, or activity-mismatched iBeacon device', async () => {
  for (const mutate of [
    async () => ({ ...beaconProof, minor: 9 }),
    async (database) => { await seed(database, 'devices', 'device-1', { organizationId: 'org-1', status: 'disabled', ...beaconProof }); return beaconProof; },
    async (database) => { await seed(database, 'devices', 'device-2', { organizationId: 'org-1', status: 'active', ...beaconProof }); return { ...beaconProof, minor: 2 }; },
  ]) {
    const database = createMemoryCloudDatabase();
    await seedActivity(database, 'guest');
    const proof = await mutate(database);
    const service = createParticipantEntry({ database, now: fixedNow });

    await assert.rejects(
      () => service.checkIn({ openId: 'openid-guest', organizationId: 'org-1', activityId: 'activity-1', name: '临时访客', unit: '社区居民', memberNo: '', ...proof }),
      /iBeacon device does not match this activity/i,
    );
  }
});

test('checks in with an exact active iBeacon device and stores the method', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'guest');
  const service = createAttendanceParticipantEntry({ database, now: fixedNow });

  const result = await service.checkIn({ openId: 'openid-guest', organizationId: 'org-1', activityId: 'activity-1', name: '临时访客', unit: '社区居民', memberNo: '', ...beaconProof });

  assert.equal(result.record.method, 'ibeacon');
});

test('claims a matching roster member and checks in the existing attendance record', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'roster');
  await seed(database, 'memberProfiles', 'member-1', { organizationId: 'org-1', managerId: 'manager-a', name: '方磊', memberNo: '20260001', groups: ['开放参与'] });
  await seed(database, 'attendanceRecords', 'record-1', {
    activityId: 'activity-1', organizationId: 'org-1', managerId: 'manager-a', memberProfileId: 'member-1', memberName: '方磊', memberNo: '20260001', status: 'pending',
  });
  const service = createAttendanceParticipantEntry({ database, now: fixedNow });

  const result = await service.checkIn({ openId: 'openid-fang', organizationId: 'org-1', activityId: 'activity-1', name: '方磊', unit: '', memberNo: '20260001' });

  assert.deepEqual({ status: result.record.status, method: result.record.method, participantType: result.record.participantType }, { status: 'checked_in', method: 'ibeacon', participantType: 'member' });
  assert.equal((await list(database, 'memberProfiles', { id: 'member-1' }))[0].userId, 'wechat-user__openid-fang');
  assert.equal((await list(database, 'users', { openId: 'openid-fang' }))[0].id, 'wechat-user__openid-fang');
  assert.deepEqual((await list(database, 'roleGrants', { userId: 'wechat-user__openid-fang' })).map((grant) => ({ role: grant.role, organizationId: grant.organizationId, status: grant.status })), [
    { role: 'member', organizationId: 'org-1', status: 'active' },
  ]);
  assert.equal((await list(database, 'attendanceRecords', { activityId: 'activity-1', memberProfileId: 'member-1' }))[0].checkedAt, '2026-09-04T08:30:00.000Z');
});

test('resolves WeChat identity to the canonical platform user before binding a roster member', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'roster');
  await seed(database, 'users', 'user-fang', { openId: 'openid-fang', status: 'active' });
  await seed(database, 'memberProfiles', 'member-1', { organizationId: 'org-1', managerId: 'manager-a', name: '方磊', memberNo: '20260001', groups: ['开放参与'], userId: 'user-fang' });
  await seed(database, 'attendanceRecords', 'record-1', {
    activityId: 'activity-1', organizationId: 'org-1', managerId: 'manager-a', memberProfileId: 'member-1', memberName: '方磊', memberNo: '20260001', status: 'pending',
  });
  const service = createAttendanceParticipantEntry({ database, now: fixedNow });

  const result = await service.checkIn({ openId: 'openid-fang', organizationId: 'org-1', activityId: 'activity-1', name: '方磊', unit: '', memberNo: '20260001' });

  assert.equal(result.record.userId, 'user-fang');
  assert.equal((await list(database, 'memberProfiles', { id: 'member-1' }))[0].userId, 'user-fang');
});

test('does not reactivate a disabled platform user during check-in', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'guest');
  await seed(database, 'users', 'wechat-user__openid-disabled', { openId: 'openid-disabled', status: 'disabled' });
  const service = createAttendanceParticipantEntry({ database, now: fixedNow });

  await assert.rejects(
    () => service.checkIn({ openId: 'openid-disabled', organizationId: 'org-1', activityId: 'activity-1', name: '停用用户', unit: '社区居民', memberNo: '' }),
    /not active/i,
  );
  assert.equal((await list(database, 'users', { id: 'wechat-user__openid-disabled' }))[0].status, 'disabled');
});

test('does not restore a revoked or expired member grant during check-in', async () => {
  for (const grant of [
    { id: 'grant-revoked', status: 'revoked', effectiveFrom: '2026-01-01' },
    { id: 'grant-expired', status: 'active', effectiveFrom: '2026-01-01', effectiveTo: '2026-09-03' },
  ]) {
    const database = createMemoryCloudDatabase();
    await seedActivity(database, 'roster');
    await seed(database, 'users', 'user-fang', { openId: 'openid-fang', status: 'active' });
    await seed(database, 'memberProfiles', 'member-1', { organizationId: 'org-1', managerId: 'manager-a', name: '方磊', memberNo: '20260001', userId: 'user-fang' });
    await seed(database, 'attendanceRecords', 'record-1', {
      activityId: 'activity-1', organizationId: 'org-1', managerId: 'manager-a', memberProfileId: 'member-1', memberName: '方磊', memberNo: '20260001', status: 'pending',
    });
    await seed(database, 'roleGrants', grant.id, { userId: 'user-fang', organizationId: 'org-1', role: 'member', permissionCodes: [], ...grant });
    const service = createAttendanceParticipantEntry({ database, now: fixedNow });

    await assert.rejects(
      () => service.checkIn({ openId: 'openid-fang', organizationId: 'org-1', activityId: 'activity-1', name: '方磊', unit: '', memberNo: '20260001' }),
      /member access is not active/i,
    );
    assert.equal((await list(database, 'roleGrants', { userId: 'user-fang' })).length, 1);
  }
});

test('creates and binds a member profile for first registration before checking in', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'self_registration');
  const service = createAttendanceParticipantEntry({ database, now: fixedNow, memberIdGenerator: () => 'member-new' });

  const result = await service.checkIn({ openId: 'openid-new', organizationId: 'org-1', activityId: 'activity-1', name: '新成员', unit: '青柠学院', memberNo: 'S-009' });

  assert.deepEqual((await list(database, 'memberProfiles', { id: 'member-new' })).map((item) => ({ name: item.name, memberNo: item.memberNo, unit: item.unit, userId: item.userId })), [
    { name: '新成员', memberNo: 'S-009', unit: '青柠学院', userId: 'wechat-user__openid-new' },
  ]);
  assert.deepEqual({ participantType: result.record.participantType, memberProfileId: result.record.memberProfileId, status: result.record.status }, { participantType: 'member', memberProfileId: 'member-new', status: 'checked_in' });
  assert.equal((await list(database, 'roleGrants', { userId: 'wechat-user__openid-new', role: 'member' })).length, 1);
});

test('prevents one account from creating a second self-registration profile', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'self_registration');
  await seed(database, 'memberProfiles', 'member-existing', {
    organizationId: 'org-1', managerId: 'manager-a', name: '已有成员', memberNo: 'S-001', unit: '青柠学院', userId: 'wechat-user__openid-new', status: 'active',
  });
  const service = createAttendanceParticipantEntry({ database, now: fixedNow, memberIdGenerator: () => 'member-duplicate' });

  await assert.rejects(
    () => service.checkIn({ openId: 'openid-new', organizationId: 'org-1', activityId: 'activity-1', name: '另一个名字', unit: '其他单位', memberNo: 'S-009' }),
    /already linked/i,
  );
  assert.deepEqual(await list(database, 'memberProfiles', { id: 'member-duplicate' }), []);
});

test('keeps the original timestamp when a checked-in participant scans again', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'guest');
  await seed(database, 'attendanceRecords', 'guest-record', {
    activityId: 'activity-1', organizationId: 'org-1', managerId: 'manager-a', participantType: 'guest', userId: 'wechat-user__openid-guest',
    memberName: '临时访客', unit: '社区居民', status: 'checked_in', checkedAt: '2026-09-04T08:05:00.000Z', updatedAt: '2026-09-04T08:05:00.000Z', method: 'qrcode',
  });
  const service = createAttendanceParticipantEntry({ database, now: fixedNow });
  const before = (await list(database, 'attendanceRecords', { id: 'guest-record' }))[0];

  const result = await service.checkIn({ openId: 'openid-guest', organizationId: 'org-1', activityId: 'activity-1', name: '被篡改的姓名', unit: '被篡改的单位', memberNo: '' });

  assert.equal(result.record.checkedAt, '2026-09-04T08:05:00.000Z');
  assert.deepEqual((await list(database, 'attendanceRecords', { id: 'guest-record' }))[0], before);
});

test('does not let a normal scan bypass late check-in review', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'guest');
  await seed(database, 'attendanceRecords', 'guest-record', {
    activityId: 'activity-1', organizationId: 'org-1', managerId: 'manager-a', participantType: 'guest', userId: 'wechat-user__openid-guest',
    memberName: '临时访客', unit: '社区居民', status: 'late_pending_review',
  });
  const service = createAttendanceParticipantEntry({ database, now: fixedNow });

  await assert.rejects(
    () => service.checkIn({ openId: 'openid-guest', organizationId: 'org-1', activityId: 'activity-1', name: '临时访客', unit: '社区居民', memberNo: '' }),
    /current status/i,
  );
});

test('stores a guest attendance record without creating a member profile', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'guest');
  const service = createAttendanceParticipantEntry({ database, now: fixedNow });

  const result = await service.checkIn({ openId: 'openid-guest', organizationId: 'org-1', activityId: 'activity-1', name: '临时访客', unit: '社区居民', memberNo: '' });

  assert.deepEqual({ participantType: result.record.participantType, memberName: result.record.memberName, unit: result.record.unit, status: result.record.status }, { participantType: 'guest', memberName: '临时访客', unit: '社区居民', status: 'checked_in' });
  assert.deepEqual(await list(database, 'memberProfiles', { organizationId: 'org-1' }), []);
  assert.deepEqual(await list(database, 'roleGrants', { userId: 'wechat-user__openid-guest' }), []);
  assert.equal((await list(database, 'attendanceRecords', { activityId: 'activity-1', userId: 'wechat-user__openid-guest' })).length, 1);
});

test('rejects roster details that do not match one exact member', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'roster');
  const service = createAttendanceParticipantEntry({ database, now: fixedNow });

  await assert.rejects(
    () => service.checkIn({ openId: 'openid-missing', organizationId: 'org-1', activityId: 'activity-1', name: '不存在', unit: '', memberNo: '404' }),
    /roster member was not found/i,
  );
});

test('does not overwrite a terminal attendance status', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'roster');
  await seed(database, 'memberProfiles', 'member-1', { organizationId: 'org-1', managerId: 'manager-a', name: '方磊', memberNo: '20260001' });
  await seed(database, 'attendanceRecords', 'record-1', {
    activityId: 'activity-1', organizationId: 'org-1', managerId: 'manager-a', memberProfileId: 'member-1', memberName: '方磊', memberNo: '20260001', status: 'approved_leave',
  });
  const service = createAttendanceParticipantEntry({ database, now: fixedNow });

  await assert.rejects(
    () => service.checkIn({ openId: 'openid-fang', organizationId: 'org-1', activityId: 'activity-1', name: '方磊', unit: '', memberNo: '20260001' }),
    /current status/i,
  );
  assert.equal((await list(database, 'attendanceRecords', { id: 'record-1' }))[0].status, 'approved_leave');
});

test('rejects check-in outside the activity time range', async () => {
  const database = createMemoryCloudDatabase();
  await seedActivity(database, 'guest');
  const service = createAttendanceParticipantEntry({ database, now: () => new Date('2026-09-04T07:59:59Z') });

  await assert.rejects(
    () => service.checkIn({ openId: 'openid-guest', organizationId: 'org-1', activityId: 'activity-1', name: '临时访客', unit: '社区居民', memberNo: '' }),
    /activity time/i,
  );
});
