import { randomUUID } from 'node:crypto';

type Database = { collection(name: string): any; runTransaction<T>(work: (transaction: Database) => Promise<T>): Promise<T> };
type DeviceInput = { organizationId: string; actorId: string; name: string; uuid: string; major: number; minor: number };
type SessionInput = { organizationId: string; actorId: string; name: string; location: string; instructions?: string; groupNames: string[]; deviceId: string; startsAt: string; onTimeUntil: string; closesAt: string };
type Beacon = { uuid: string; major: number; minor: number; rssi?: number };

const key = (value: string) => encodeURIComponent(value);
const rows = async (database: Database, collection: string, filter: Record<string, string>) =>
  (await database.collection(collection).where(filter).limit(1000).get()).data ?? [];
const optionalRecord = async (database: Database, collection: string, id: string) => {
  const documentId = key(id);
  try {
    return (await database.collection(collection).doc(documentId).get()).data ?? null;
  } catch (error) {
    if (String((error as Error)?.message ?? error).includes(`document with _id ${documentId} does not exist`)) return null;
    throw error;
  }
};
const trim = (value: unknown) => typeof value === 'string' ? value.trim() : '';
const normalUuid = (value: unknown) => trim(value).toLowerCase();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const validPart = (value: unknown) => Number.isInteger(value) && Number(value) >= 0 && Number(value) <= 65535;

export function createCheckinService({ database, now = () => new Date() }: { database: Database; now?: () => Date }) {
  async function role(userId: string, organizationId: string) {
    const on = now().toISOString().slice(0, 10);
    const grants = await rows(database, 'roleGrants', { userId, organizationId });
    const active = grants.find((grant: any) => (grant.role === 'admin' || grant.role === 'super_admin') && grant.status === 'active' && String(grant.effectiveFrom ?? grant.startAt ?? '') <= on && (!grant.effectiveTo && !grant.endAt || String(grant.effectiveTo ?? grant.endAt) >= on));
    if (!active) throw new Error('当前账号没有该组织的管理员权限。');
    return active.role as 'admin' | 'super_admin';
  }

  function validateDevice(input: { name: string; uuid: string; major: number; minor: number }) {
    const name = trim(input.name);
    const uuid = normalUuid(input.uuid);
    if (!name || name.length > 60) throw new Error('请填写设备名称（不超过 60 字）。');
    if (!uuidPattern.test(uuid) || !validPart(input.major) || !validPart(input.minor)) throw new Error('请填写有效的 UUID、Major 和 Minor。');
    return { name, uuid, major: Number(input.major), minor: Number(input.minor) };
  }

  async function ensureUniqueDevice(organizationId: string, identifiers: { uuid: string; major: number; minor: number }, exceptId = '') {
    const existing = await rows(database, 'checkinDevices', { organizationId });
    if (existing.some((item: any) => item.id !== exceptId && item.uuid === identifiers.uuid && item.major === identifiers.major && item.minor === identifiers.minor)) throw new Error('该 iBeacon 标识已登记，请核对设备。');
  }

  return {
    async registerDevice(input: DeviceInput) {
      const actorRole = await role(input.actorId, input.organizationId);
      const details = validateDevice(input);
      await ensureUniqueDevice(input.organizationId, details);
      const timestamp = now().toISOString();
      const registered = { id: `checkin-device-${randomUUID()}`, organizationId: input.organizationId, managerId: input.actorId, ...details,
        status: actorRole === 'super_admin' ? 'approved' : 'pending', createdAt: timestamp, updatedAt: timestamp, createdBy: input.actorId,
        ...(actorRole === 'super_admin' ? { reviewerId: input.actorId, reviewedAt: timestamp } : {}) };
      await database.collection('checkinDevices').doc(key(registered.id)).set({ data: registered });
      return registered;
    },
    async listDevices({ organizationId, actorId }: { organizationId: string; actorId: string }) {
      const actorRole = await role(actorId, organizationId);
      const items = await rows(database, 'checkinDevices', { organizationId });
      const visible = items.filter((item: any) => actorRole === 'super_admin' || item.managerId === actorId)
        .sort((a: any, b: any) => String(b.createdAt).localeCompare(String(a.createdAt)));
      return Promise.all(visible.map(async (item: any) => {
        if (item.managerId === actorId) return { ...item, ownerName: '我' };
        const owner = (await database.collection('users').doc(key(item.managerId)).get()).data;
        return { ...item, ownerName: String(owner?.displayName ?? item.managerId) };
      }));
    },
    async updateDevice({ organizationId, actorId, deviceId, changes }: { organizationId: string; actorId: string; deviceId: string; changes: Partial<DeviceInput> }) {
      const actorRole = await role(actorId, organizationId);
      const ref = database.collection('checkinDevices').doc(key(deviceId));
      const current = (await ref.get()).data;
      if (!current || current.organizationId !== organizationId || current.managerId !== actorId || current.status === 'disabled') throw new Error('设备不存在或不属于当前管理员。');
      const details = validateDevice({ ...current, ...changes });
      await ensureUniqueDevice(organizationId, details, deviceId);
      const identifiersChanged = details.uuid !== current.uuid || details.major !== current.major || details.minor !== current.minor;
      const requiresReview = identifiersChanged || current.status === 'rejected';
      const status = requiresReview ? actorRole === 'super_admin' ? 'approved' : 'pending' : current.status;
      const update = { ...details, status, updatedAt: now().toISOString(), ...(requiresReview ? { reviewerId: status === 'approved' ? actorId : '', reviewedAt: status === 'approved' ? now().toISOString() : '', reviewNote: '' } : {}) };
      await ref.update({ data: update });
      return { ...current, ...update };
    },
    async reviewDevice({ organizationId, actorId, deviceId, decision, note = '' }: { organizationId: string; actorId: string; deviceId: string; decision: 'approved' | 'rejected'; note?: string }) {
      if (await role(actorId, organizationId) !== 'super_admin') throw new Error('只有超级管理员可以审核设备。');
      if (decision !== 'approved' && decision !== 'rejected') throw new Error('审核结果无效。');
      const timestamp = now().toISOString();
      return database.runTransaction(async (transaction) => {
        const ref = transaction.collection('checkinDevices').doc(key(deviceId));
        const current = (await ref.get()).data;
        if (!current || current.organizationId !== organizationId) throw new Error('设备不存在。');
        if (current.status !== 'pending') throw new Error('设备申请已处理，请刷新列表。');
        const updates = { status: decision, reviewerId: actorId, reviewedAt: timestamp, updatedAt: timestamp, reviewNote: trim(note).slice(0, 300) };
        await ref.update({ data: updates });
        const logId = `checkin-device-review-${randomUUID()}`;
        await transaction.collection('auditLogs').doc(key(logId)).set({ data: { id: logId, organizationId, actorId, targetType: 'checkinDevice', targetId: deviceId, action: `checkin_device.${decision}`, createdAt: timestamp } });
        return { ...current, ...updates };
      });
    },
    async disableDevice({ organizationId, actorId, deviceId }: { organizationId: string; actorId: string; deviceId: string }) {
      await role(actorId, organizationId);
      const ref = database.collection('checkinDevices').doc(key(deviceId));
      const current = (await ref.get()).data;
      if (!current || current.organizationId !== organizationId || current.managerId !== actorId || current.status === 'disabled') throw new Error('设备不存在或已停用。');
      const updates = { status: 'disabled', disabledAt: now().toISOString(), updatedAt: now().toISOString() };
      await ref.update({ data: updates });
      return { ...current, ...updates };
    },
    async createSession(input: SessionInput) {
      await role(input.actorId, input.organizationId);
      const name = trim(input.name);
      const location = trim(input.location);
      const instructions = trim(input.instructions);
      const groupNames = [...new Set((input.groupNames ?? []).map(trim).filter(Boolean))];
      if (!name || name.length > 100 || !groupNames.length || groupNames.length > 20) throw new Error('请填写签到名称并选择群组。');
      if (!location || location.length > 100) throw new Error('请填写签到地点（不超过 100 字）。');
      if (instructions.length > 500) throw new Error('签到事项不能超过 500 字。');
      const starts = Date.parse(input.startsAt);
      const onTime = Date.parse(input.onTimeUntil);
      const closes = Date.parse(input.closesAt);
      if (![starts, onTime, closes].every(Number.isFinite) || starts >= onTime || onTime > closes || closes - starts > 24 * 60 * 60_000) throw new Error('请设置有效的开始、准时截止和结束时间。');
      const device = (await database.collection('checkinDevices').doc(key(input.deviceId)).get()).data;
      if (!device || device.organizationId !== input.organizationId || device.managerId !== input.actorId || device.status !== 'approved') throw new Error('请选择自己已审核通过的设备。');
      const roster = (await rows(database, 'memberProfiles', { organizationId: input.organizationId, managerId: input.actorId }))
        .filter((item: any) => item.status !== 'archived' && Array.isArray(item.groups) && item.groups.some((group: string) => groupNames.includes(group)));
      if (!roster.length) throw new Error('所选群组没有有效名册人员。');
      const participants = roster.map((item: any) => ({ id: String(item.id ?? item._id), name: String(item.name ?? ''), memberNo: String(item.memberNo ?? ''), groups: item.groups.filter((group: string) => groupNames.includes(group)) }));
      const timestamp = now().toISOString();
      const session = { id: `checkin-session-${randomUUID()}`, organizationId: input.organizationId, managerId: input.actorId, name, location, instructions, deviceId: device.id,
        groupNames, participants, startsAt: new Date(starts).toISOString(), onTimeUntil: new Date(onTime).toISOString(), closesAt: new Date(closes).toISOString(),
        createdAt: timestamp, updatedAt: timestamp, createdBy: input.actorId };
      await database.collection('checkinSessions').doc(key(session.id)).set({ data: session });
      return session;
    },
    async listSessions({ organizationId, actorId }: { organizationId: string; actorId: string }) {
      await role(actorId, organizationId);
      return (await rows(database, 'checkinSessions', { organizationId, managerId: actorId })).sort((a: any, b: any) => String(b.startsAt).localeCompare(String(a.startsAt)));
    },
    async sessionRoster({ organizationId, actorId, sessionId }: { organizationId: string; actorId: string; sessionId: string }) {
      await role(actorId, organizationId);
      const session = (await database.collection('checkinSessions').doc(key(sessionId)).get()).data;
      if (!session || session.organizationId !== organizationId || session.managerId !== actorId) throw new Error('签到任务不存在或无权查看。');
      const [records, leaves] = await Promise.all([rows(database, 'checkinRecords', { sessionId }), rows(database, 'checkinLeaveRequests', { sessionId })]);
      const byProfile = new Map(records.map((item: any) => [item.memberProfileId, item]));
      const leaveByProfile = new Map(leaves.map((item: any) => [item.memberProfileId, item]));
      const people = session.participants.map((participant: any) => ({ ...participant, record: byProfile.get(participant.id) ?? null, leave: leaveByProfile.get(participant.id) ?? null }));
      return { session, people, counts: { total: people.length, onTime: people.filter((item: any) => item.record?.status === 'on_time').length,
        late: people.filter((item: any) => item.record?.status === 'late').length, approvedLeave: people.filter((item: any) => !item.record && item.leave?.status === 'approved').length,
        pendingLeave: people.filter((item: any) => !item.record && item.leave?.status === 'pending').length,
        missing: people.filter((item: any) => !item.record && !['approved', 'pending'].includes(item.leave?.status)).length } };
    },
    async memberSessions({ userId }: { userId: string }) {
      const profiles = (await rows(database, 'memberProfiles', { userId })).filter((item: any) => item.status !== 'archived');
      const scopes = [...new Set(profiles.map((item: any) => `${item.organizationId}\u0000${item.managerId}`))];
      const sessions = (await Promise.all(scopes.map(async (scope: string) => {
        const [organizationId, managerId] = scope.split('\u0000');
        return rows(database, 'checkinSessions', { organizationId, managerId });
      }))).flat();
      const assigned = sessions.filter((session: any) => session.participants.some((item: any) => profiles.some((profile: any) => String(profile.id ?? profile._id) === item.id)));
      return Promise.all(assigned.sort((a: any, b: any) => String(b.startsAt).localeCompare(String(a.startsAt))).map(async (session: any) => {
        const device = (await database.collection('checkinDevices').doc(key(session.deviceId)).get()).data;
        const participant = session.participants.find((item: any) => profiles.some((profile: any) => String(profile.id ?? profile._id) === item.id));
        const record = await optionalRecord(database, 'checkinRecords', `${session.id}:${participant.id}`);
        const leave = await optionalRecord(database, 'checkinLeaveRequests', `${session.id}:${participant.id}`);
        return { id: session.id, name: session.name, location: session.location ?? '', instructions: session.instructions ?? '', organizationId: session.organizationId, managerId: session.managerId,
          memberProfileId: participant.id, startsAt: session.startsAt, onTimeUntil: session.onTimeUntil, closesAt: session.closesAt,
          device: device?.status === 'approved' ? { uuid: device.uuid, major: device.major, minor: device.minor } : null,
          record: record ? { status: record.status, checkedAt: record.checkedAt } : null,
          leave: leave ? { status: leave.status, reason: leave.reason, proofFileId: leave.proofFileId, submittedAt: leave.submittedAt, reviewedAt: leave.reviewedAt ?? '', reviewNote: leave.reviewNote ?? '' } : null };
      }));
    },
    async requestLeave({ userId, sessionId, reason, proofFileId }: { userId: string; sessionId: string; reason: string; proofFileId: string }) {
      const session = (await database.collection('checkinSessions').doc(key(sessionId)).get()).data;
      if (!session) throw new Error('签到任务不存在。');
      if (now().getTime() > Date.parse(session.closesAt)) throw new Error('这次签到已结束，无法再申请请假。');
      const profiles = (await rows(database, 'memberProfiles', { userId, organizationId: session.organizationId }))
        .filter((item: any) => item.status !== 'archived' && item.managerId === session.managerId);
      const participant = session.participants.find((item: any) => profiles.some((profile: any) => String(profile.id ?? profile._id) === item.id));
      if (!participant) throw new Error('当前微信身份不在这次签到的参与人员中。');
      const explanation = trim(reason);
      if (explanation.length < 5 || explanation.length > 500) throw new Error('请填写 5 至 500 字的请假说明。');
      const expectedPath = `/checkin-leave/${key(sessionId)}/${key(participant.id)}/`;
      if (!proofFileId.startsWith('cloud://') || !proofFileId.includes(expectedPath) || !/\.(jpe?g|png|webp)$/i.test(proofFileId) || proofFileId.length > 500) throw new Error('请上传本次签到的证明图片。');
      const id = `${sessionId}:${participant.id}`;
      return database.runTransaction(async (transaction) => {
        if (await optionalRecord(transaction, 'checkinRecords', id)) throw new Error('已经签到，无需再申请请假。');
        const current = await optionalRecord(transaction, 'checkinLeaveRequests', id);
        if (current?.status === 'pending') throw new Error('请假申请正在审核，请勿重复提交。');
        if (current?.status === 'approved') throw new Error('请假已批准，无需重复申请。');
        const timestamp = now().toISOString();
        const request = { id, sessionId, organizationId: session.organizationId, managerId: session.managerId, memberProfileId: participant.id, userId,
          reason: explanation, proofFileId, status: 'pending', submittedAt: timestamp, createdAt: current?.createdAt ?? timestamp,
          updatedAt: timestamp, revision: Number(current?.revision ?? 0) + 1, reviewedAt: '', reviewerId: '', reviewNote: '' };
        await transaction.collection('checkinLeaveRequests').doc(key(id)).set({ data: request });
        return request;
      });
    },
    async reviewLeave({ organizationId, actorId, sessionId, memberProfileId, decision, note = '' }: { organizationId: string; actorId: string; sessionId: string; memberProfileId: string; decision: 'approved' | 'rejected'; note?: string }) {
      await role(actorId, organizationId);
      const session = (await database.collection('checkinSessions').doc(key(sessionId)).get()).data;
      if (!session || session.organizationId !== organizationId || session.managerId !== actorId) throw new Error('签到任务不存在或无权审核。');
      if (!['approved', 'rejected'].includes(decision)) throw new Error('审核结果无效。');
      const id = `${sessionId}:${memberProfileId}`;
      return database.runTransaction(async (transaction) => {
        const current = await optionalRecord(transaction, 'checkinLeaveRequests', id);
        if (!current || current.status !== 'pending' || current.managerId !== actorId) throw new Error('请假申请不存在或已处理。');
        if (await optionalRecord(transaction, 'checkinRecords', id)) throw new Error('该成员已经签到，请刷新名单。');
        const timestamp = now().toISOString();
        const update = { status: decision, reviewedAt: timestamp, reviewerId: actorId, reviewNote: trim(note).slice(0, 300), updatedAt: timestamp };
        await transaction.collection('checkinLeaveRequests').doc(key(id)).update({ data: update });
        const auditId = `checkin-leave-review-${randomUUID()}`;
        await transaction.collection('auditLogs').doc(key(auditId)).set({ data: { id: auditId, organizationId, actorId, targetType: 'checkinLeaveRequest', targetId: id, action: `checkin_leave.${decision}`, createdAt: timestamp } });
        return { ...current, ...update };
      });
    },
    async checkIn({ userId, sessionId, beacon }: { userId: string; sessionId: string; beacon: Beacon }) {
      const session = (await database.collection('checkinSessions').doc(key(sessionId)).get()).data;
      if (!session) throw new Error('签到任务不存在。');
      const current = now().getTime();
      if (current < Date.parse(session.startsAt)) throw new Error('签到尚未开始。');
      if (current > Date.parse(session.closesAt)) throw new Error('签到已经结束。');
      const device = (await database.collection('checkinDevices').doc(key(session.deviceId)).get()).data;
      if (!device || device.status !== 'approved' || device.organizationId !== session.organizationId || device.managerId !== session.managerId || normalUuid(beacon?.uuid) !== device.uuid || Number(beacon?.major) !== device.major || Number(beacon?.minor) !== device.minor) throw new Error('未识别到当前任务的有效设备。');
      const profiles = (await rows(database, 'memberProfiles', { userId, organizationId: session.organizationId })).filter((item: any) => item.status !== 'archived' && item.managerId === session.managerId);
      const participant = session.participants.find((item: any) => profiles.some((profile: any) => String(profile.id ?? profile._id) === item.id));
      if (!participant) throw new Error('当前微信身份不在这次签到的参与人员中。');
      const recordId = `${session.id}:${participant.id}`;
      return database.runTransaction(async (transaction) => {
        const ref = transaction.collection('checkinRecords').doc(key(recordId));
        const existing = await optionalRecord(transaction, 'checkinRecords', recordId);
        if (existing) return existing;
        const leave = await optionalRecord(transaction, 'checkinLeaveRequests', recordId);
        if (leave?.status === 'approved') throw new Error('已批准请假，无需签到。');
        const checkedAt = now().toISOString();
        const record = { id: recordId, sessionId, organizationId: session.organizationId, managerId: session.managerId, memberProfileId: participant.id,
          userId, status: current <= Date.parse(session.onTimeUntil) ? 'on_time' : 'late', checkedAt,
          deviceId: device.id, observedRssi: Number.isFinite(beacon.rssi) ? beacon.rssi : null, createdAt: checkedAt };
        await ref.set({ data: record });
        if (leave?.status === 'pending') await transaction.collection('checkinLeaveRequests').doc(key(recordId)).update({ data: { status: 'withdrawn', updatedAt: checkedAt } });
        return record;
      });
    },
  };
}
