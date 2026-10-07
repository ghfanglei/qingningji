import assert from 'node:assert/strict';
import test from 'node:test';

import { createCheckinService } from '../src/checkin.ts';
import { createMemoryCloudDatabase } from '../../task/test/support/memory-cloud-database.mjs';

const device = { name: '我的随身信标', uuid: 'a1b2c3d4-1111-2222-3333-444455556666', major: 12, minor: 34 };

async function setup({ missingRecordThrows = false } = {}) {
  const memory = createMemoryCloudDatabase();
  const database = missingRecordThrows ? {
    collection(name) {
      const collection = memory.collection(name);
      if (name !== 'checkinRecords') return collection;
      return { ...collection, doc(id) {
        const reference = collection.doc(id);
        return { ...reference, async get() {
          const result = await reference.get();
          if (!result.data) throw new Error(`document with _id ${id} does not exist`);
          return result;
        } };
      } };
    },
    runTransaction(callback) { return memory.runTransaction(() => callback(database)); },
  } : memory;
  await database.collection('roleGrants').doc('super').set({ data: { userId: 'super', organizationId: 'org', role: 'super_admin', status: 'active', effectiveFrom: '2026-01-01' } });
  await database.collection('roleGrants').doc('admin').set({ data: { userId: 'admin', organizationId: 'org', role: 'admin', status: 'active', effectiveFrom: '2026-01-01' } });
  await database.collection('roleGrants').doc('other').set({ data: { userId: 'other', organizationId: 'org', role: 'admin', status: 'active', effectiveFrom: '2026-01-01' } });
  await database.collection('memberProfiles').doc('member-a').set({ data: { id: 'member-a', organizationId: 'org', managerId: 'admin', userId: 'student-a', name: '学员甲', memberNo: 'A001', groups: ['一班'], status: 'active' } });
  await database.collection('memberProfiles').doc('member-b').set({ data: { id: 'member-b', organizationId: 'org', managerId: 'admin', userId: 'student-b', name: '学员乙', memberNo: 'A002', groups: ['一班'], status: 'active' } });
  await database.collection('memberProfiles').doc('member-c').set({ data: { id: 'member-c', organizationId: 'org', managerId: 'other', userId: 'student-c', name: '学员丙', memberNo: 'A003', groups: ['一班'], status: 'active' } });
  let current = new Date('2026-10-07T01:00:00Z');
  const service = createCheckinService({ database, now: () => current });
  return { database, service, setNow: (value) => { current = new Date(value); } };
}

test('an unsigned member can read an assigned sign-in and create the first record with the CloudBase missing-document behavior', async () => {
  const { service } = await setup({ missingRecordThrows: true });
  const registered = await service.registerDevice({ organizationId: 'org', actorId: 'admin', ...device });
  await service.reviewDevice({ organizationId: 'org', actorId: 'super', deviceId: registered.id, decision: 'approved' });
  const session = await service.createSession({ organizationId: 'org', actorId: 'admin', name: '现场签到', location: '会场', groupNames: ['一班'], deviceId: registered.id, startsAt: '2026-10-07T00:30:00Z', onTimeUntil: '2026-10-07T01:10:00Z', closesAt: '2026-10-07T01:30:00Z' });
  const assigned = await service.memberSessions({ userId: 'student-a' });
  assert.equal(assigned[0].id, session.id);
  assert.equal(assigned[0].record, null);
  const result = await service.checkIn({ userId: 'student-a', sessionId: session.id, beacon: device });
  assert.equal(result.status, 'on_time');
  assert.equal((await service.memberSessions({ userId: 'student-a' }))[0].record.status, 'on_time');
});

test('an administrator registers a private beacon and a super administrator reviews it', async () => {
  const { service } = await setup();
  await assert.rejects(() => service.registerDevice({ organizationId: 'org', actorId: 'outsider', ...device }), /管理员/);
  const pending = await service.registerDevice({ organizationId: 'org', actorId: 'admin', ...device });
  assert.equal(pending.status, 'pending');
  assert.equal('location' in pending, false);
  assert.equal((await service.listDevices({ organizationId: 'org', actorId: 'other' })).length, 0);
  assert.equal((await service.listDevices({ organizationId: 'org', actorId: 'super' })).length, 1);
  await assert.rejects(() => service.reviewDevice({ organizationId: 'org', actorId: 'other', deviceId: pending.id, decision: 'approved' }), /超级管理员/);
  const approved = await service.reviewDevice({ organizationId: 'org', actorId: 'super', deviceId: pending.id, decision: 'approved' });
  assert.equal(approved.status, 'approved');
  await assert.rejects(() => service.reviewDevice({ organizationId: 'org', actorId: 'super', deviceId: pending.id, decision: 'rejected' }), /已处理/);
  await assert.rejects(() => service.registerDevice({ organizationId: 'org', actorId: 'other', ...device }), /已登记/);
  const revised = await service.updateDevice({ organizationId: 'org', actorId: 'admin', deviceId: pending.id, changes: { major: 13 } });
  assert.equal(revised.status, 'pending');
  await service.reviewDevice({ organizationId: 'org', actorId: 'super', deviceId: pending.id, decision: 'rejected', note: '请核对设备名称' });
  const resubmitted = await service.updateDevice({ organizationId: 'org', actorId: 'admin', deviceId: pending.id, changes: { name: '备用随身信标' } });
  assert.equal(resubmitted.status, 'pending');
});

test('a published task snapshots only the owner roster and accepts one on-time or late check-in', async () => {
  const { service, setNow } = await setup();
  const registered = await service.registerDevice({ organizationId: 'org', actorId: 'admin', ...device });
  const input = { organizationId: 'org', actorId: 'admin', name: '上午签到', location: '体育馆入口', instructions: '集合后签到', groupNames: ['一班'], deviceId: registered.id, startsAt: '2026-10-07T01:00:00Z', onTimeUntil: '2026-10-07T01:10:00Z', closesAt: '2026-10-07T01:30:00Z' };
  await assert.rejects(() => service.createSession(input), /审核/);
  await service.reviewDevice({ organizationId: 'org', actorId: 'super', deviceId: registered.id, decision: 'approved' });
  await assert.rejects(() => service.createSession({ ...input, actorId: 'other' }), /设备/);
  const session = await service.createSession(input);
  assert.equal(session.location, '体育馆入口');
  assert.equal(session.instructions, '集合后签到');
  assert.deepEqual(session.participants.map((item) => item.id).sort(), ['member-a', 'member-b']);
  const assigned = await service.memberSessions({ userId: 'student-a' });
  assert.equal(assigned[0].location, '体育馆入口');
  assert.equal(assigned[0].instructions, '集合后签到');
  const evidence = { uuid: device.uuid, major: device.major, minor: device.minor, rssi: -54 };
  await assert.rejects(() => service.checkIn({ userId: 'student-c', sessionId: session.id, beacon: evidence }), /参与人员/);
  await assert.rejects(() => service.checkIn({ userId: 'student-a', sessionId: session.id, beacon: { ...evidence, minor: 99 } }), /设备/);
  const first = await service.checkIn({ userId: 'student-a', sessionId: session.id, beacon: evidence });
  assert.equal(first.status, 'on_time');
  assert.equal((await service.checkIn({ userId: 'student-a', sessionId: session.id, beacon: evidence })).id, first.id);
  setNow('2026-10-07T01:15:00Z');
  const late = await service.checkIn({ userId: 'student-b', sessionId: session.id, beacon: evidence });
  assert.equal(late.status, 'late');
  const report = await service.sessionRoster({ organizationId: 'org', actorId: 'admin', sessionId: session.id });
  assert.equal(report.counts.onTime, 1);
  assert.equal(report.counts.late, 1);
  assert.equal(report.counts.missing, 0);
  setNow('2026-10-07T01:31:00Z');
  await assert.rejects(() => service.checkIn({ userId: 'student-b', sessionId: session.id, beacon: evidence }), /结束/);
});

test('a sign-in session needs a place but the portable beacon has none', async () => {
  const { service } = await setup();
  const registered = await service.registerDevice({ organizationId: 'org', actorId: 'admin', ...device });
  await service.reviewDevice({ organizationId: 'org', actorId: 'super', deviceId: registered.id, decision: 'approved' });
  assert.equal('location' in registered, false);
  await assert.rejects(() => service.createSession({ organizationId: 'org', actorId: 'admin', name: '上午签到', location: '', groupNames: ['一班'], deviceId: registered.id, startsAt: '2026-10-07T01:00:00Z', onTimeUntil: '2026-10-07T01:10:00Z', closesAt: '2026-10-07T01:30:00Z' }), /签到地点/);
});

test('a roster member applies for leave with an image and the task owner reviews it', async () => {
  const { service } = await setup({ missingRecordThrows: true });
  const registered = await service.registerDevice({ organizationId: 'org', actorId: 'admin', ...device });
  await service.reviewDevice({ organizationId: 'org', actorId: 'super', deviceId: registered.id, decision: 'approved' });
  const session = await service.createSession({ organizationId: 'org', actorId: 'admin', name: '现场签到', location: '会场', groupNames: ['一班'], deviceId: registered.id, startsAt: '2026-10-07T00:30:00Z', onTimeUntil: '2026-10-07T01:10:00Z', closesAt: '2026-10-07T01:30:00Z' });
  const proofFileId = `cloud://dev/checkin-leave/${session.id}/member-a/proof.jpg`;
  await assert.rejects(() => service.requestLeave({ userId: 'student-c', sessionId: session.id, reason: '因病请假，无法到场。', proofFileId }), /参与人员/);
  await assert.rejects(() => service.requestLeave({ userId: 'student-a', sessionId: session.id, reason: '因病请假，无法到场。', proofFileId: 'cloud://dev/other/file.jpg' }), /证明图片/);
  const request = await service.requestLeave({ userId: 'student-a', sessionId: session.id, reason: '因病请假，无法到场。', proofFileId });
  assert.equal(request.status, 'pending');
  assert.equal((await service.memberSessions({ userId: 'student-a' }))[0].leave.status, 'pending');
  await assert.rejects(() => service.reviewLeave({ organizationId: 'org', actorId: 'other', sessionId: session.id, memberProfileId: 'member-a', decision: 'approved' }), /无权/);
  await service.reviewLeave({ organizationId: 'org', actorId: 'admin', sessionId: session.id, memberProfileId: 'member-a', decision: 'approved' });
  const roster = await service.sessionRoster({ organizationId: 'org', actorId: 'admin', sessionId: session.id });
  assert.equal(roster.counts.approvedLeave, 1);
  assert.equal(roster.counts.missing, 1);
  assert.equal(roster.people.find((person) => person.id === 'member-a').leave.status, 'approved');
  await assert.rejects(() => service.checkIn({ userId: 'student-a', sessionId: session.id, beacon: device }), /已批准请假/);
});

test('a rejected leave can be corrected, and checking in withdraws a pending leave', async () => {
  const { service } = await setup();
  const registered = await service.registerDevice({ organizationId: 'org', actorId: 'admin', ...device });
  await service.reviewDevice({ organizationId: 'org', actorId: 'super', deviceId: registered.id, decision: 'approved' });
  const session = await service.createSession({ organizationId: 'org', actorId: 'admin', name: '现场签到', location: '会场', groupNames: ['一班'], deviceId: registered.id, startsAt: '2026-10-07T00:30:00Z', onTimeUntil: '2026-10-07T01:10:00Z', closesAt: '2026-10-07T01:30:00Z' });
  const proofFileId = `cloud://dev/checkin-leave/${session.id}/member-a/proof.jpg`;
  await service.requestLeave({ userId: 'student-a', sessionId: session.id, reason: '无法到场，申请请假。', proofFileId });
  await service.reviewLeave({ organizationId: 'org', actorId: 'admin', sessionId: session.id, memberProfileId: 'member-a', decision: 'rejected', note: '请补充证明' });
  assert.equal((await service.memberSessions({ userId: 'student-a' }))[0].leave.reviewNote, '请补充证明');
  await service.requestLeave({ userId: 'student-a', sessionId: session.id, reason: '补充了医院证明，申请请假。', proofFileId });
  await service.checkIn({ userId: 'student-a', sessionId: session.id, beacon: device });
  assert.equal((await service.memberSessions({ userId: 'student-a' }))[0].leave.status, 'withdrawn');
});

test('an unsigned participant may submit leave after sign-in closes, while duplicate or signed requests stay blocked', async () => {
  const { service, setNow } = await setup();
  const registered = await service.registerDevice({ organizationId: 'org', actorId: 'admin', ...device });
  await service.reviewDevice({ organizationId: 'org', actorId: 'super', deviceId: registered.id, decision: 'approved' });
  const session = await service.createSession({ organizationId: 'org', actorId: 'admin', name: '现场签到', location: '会场', groupNames: ['一班'], deviceId: registered.id, startsAt: '2026-10-07T00:30:00Z', onTimeUntil: '2026-10-07T01:10:00Z', closesAt: '2026-10-07T01:30:00Z' });
  const proofFileId = `cloud://dev/checkin-leave/${session.id}/member-a/proof.jpg`;
  await service.checkIn({ userId: 'student-b', sessionId: session.id, beacon: device });
  setNow('2026-10-08T01:00:00Z');
  const request = await service.requestLeave({ userId: 'student-a', sessionId: session.id, reason: '因病未能到场，补交请假说明。', proofFileId });
  assert.equal(request.status, 'pending');
  await assert.rejects(() => service.requestLeave({ userId: 'student-a', sessionId: session.id, reason: '再次提交请假说明。', proofFileId }), /审核/);
  await assert.rejects(() => service.requestLeave({ userId: 'student-b', sessionId: session.id, reason: '已签到后申请请假。', proofFileId: `cloud://dev/checkin-leave/${session.id}/member-b/proof.jpg` }), /已经签到/);
});
