import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  PERMISSION_CODES,
  requirePermission,
  writeAuditLog,
  type CheckinRecord,
  type Course,
  type CourseOrg,
  type OrgMember,
  type User,
} from '@qingning/shared';
import type { CheckinDatabase } from './db';
import type { CheckinDevice } from './device-service';
import { loadCheckinPermissionContext, requireActiveCheckinUser } from './permission-context';

export interface CheckinSession {
  id: string;
  title: string;
  location: string;
  description?: string;
  courseId?: string;
  orgIds: string[];
  deviceId: string;
  deviceSnapshot: {
    uuid: string;
    major: number;
    minor: number;
    name: string;
  };
  teacherId: string;
  startAt: number;
  onTimeDeadline: number;
  endAt: number;
  participantSnapshot: string[];
  status: 'active' | 'closed';
  createdAt: number;
  updatedAt: number;
}

export interface CreateCheckinSessionInput {
  title: string;
  location: string;
  description?: string;
  courseId?: string;
  orgIds?: string[];
  deviceId: string;
  startAt: number;
  onTimeDeadline: number;
  endAt: number;
}

export interface CheckinLeaveRecordLike {
  id: string;
  sessionId: string;
  userId: string;
  status: 'pending' | 'approved' | 'rejected';
}

export interface CheckinSessionDetail {
  session: CheckinSession;
  counts: {
    totalParticipants: number;
    onTimeCount: number;
    lateCount: number;
    leaveCount: number;
    absentCount: number;
  };
  onTimeUserIds: string[];
  lateUserIds: string[];
  approvedLeaveUserIds: string[];
  absentUserIds: string[];
  records: CheckinRecord[];
  leaves: CheckinLeaveRecordLike[];
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/**
 * 发布考勤任务：
 * 支持「课程 + 组织」或「纯自定义组织」，校验已审核通过的可用信标设备，
 * 并在发布瞬间冻结参与学生快照（participantSnapshot）。
 */
export async function createCheckinSession(
  db: CheckinDatabase,
  actorId: string,
  input: CreateCheckinSessionInput,
  now: () => number = Date.now
): Promise<CheckinSession> {
  const title = assertNonEmptyString(input.title, 'title');
  const location = assertNonEmptyString(input.location, 'location');
  const deviceId = assertNonEmptyString(input.deviceId, 'deviceId');

  const startAt = Number(input.startAt);
  const onTimeDeadline = Number(input.onTimeDeadline);
  const endAt = Number(input.endAt);
  if (
    !Number.isFinite(startAt) ||
    !Number.isFinite(onTimeDeadline) ||
    !Number.isFinite(endAt) ||
    startAt >= onTimeDeadline ||
    onTimeDeadline > endAt
  ) {
    throw new Error('Invalid time window: require startAt < onTimeDeadline <= endAt');
  }

  const ts = now();
  const courseId = input.courseId?.trim() || undefined;
  let course: Course | undefined;
  let targetOrgIds = [...new Set((input.orgIds ?? []).map((id) => id.trim()).filter(Boolean))];

  if (courseId) {
    const courseRes = await db.collection('courses').doc(courseId).get();
    course = courseRes.data as Course | undefined;
    if (!course) {
      throw new Error(`Course ${courseId} not found`);
    }

    const ctx = await loadCheckinPermissionContext(db, actorId, {
      courseTeacherId: course.teacherId,
      courseStatus: course.status,
      now: ts,
    });
    requirePermission(ctx, {
      permission: PERMISSION_CODES.CHECKIN_SESSION_CREATE,
      scopeType: 'course',
      scopeId: courseId,
      isWrite: true,
    });

    if (targetOrgIds.length === 0) {
      const bindingsRes = await db.collection('courseOrgs').where({ courseId }).limit(200).get();
      targetOrgIds = (bindingsRes.data as CourseOrg[]).map((b) => b.orgId);
    }
  } else {
    if (targetOrgIds.length === 0) {
      throw new Error('Either courseId or orgIds is required to publish a checkin session');
    }
    const ctx = await loadCheckinPermissionContext(db, actorId, { now: ts });
    if (ctx.user?.baseRole === 'teacher' || ctx.user?.baseRole === 'system_admin') {
      requirePermission(ctx, {
        permission: PERMISSION_CODES.CHECKIN_SESSION_CREATE,
        scopeType: 'platform',
        scopeId: 'platform',
        isWrite: true,
      });
    } else {
      requirePermission(ctx, {
        permission: PERMISSION_CODES.CHECKIN_SESSION_CREATE,
        scopeType: 'organization',
        scopeId: targetOrgIds[0],
        isWrite: true,
      });
    }
  }

  if (targetOrgIds.length === 0) {
    throw new Error('No target organization found for checkin session');
  }

  // 校验 iBeacon 设备必须为 approved（pending/rejected/disabled 均禁止使用）
  const deviceRes = await db.collection('checkinDevices').doc(deviceId).get();
  const device = deviceRes.data as CheckinDevice | undefined;
  if (!device) {
    throw new Error(`CheckinDevice ${deviceId} not found`);
  }
  if (device.status !== 'approved') {
    throw new Error(`CheckinDevice ${deviceId} is not available (status=${device.status})`);
  }

  // 发布瞬间冻结参与学生快照（仅包含目标组织下的活跃学生）
  const [membersRes, usersRes] = await Promise.all([
    db.collection('orgMembers').where({}).limit(10000).get(),
    db.collection('users').where({ baseRole: 'student', status: 'active' }).limit(5000).get(),
  ]);

  const activeStudentIds = new Set((usersRes.data as User[]).map((u) => u.id));
  const orgSet = new Set(targetOrgIds);
  const participantSet = new Set<string>();

  for (const m of membersRes.data as OrgMember[]) {
    if (orgSet.has(m.orgId) && activeStudentIds.has(m.userId)) {
      participantSet.add(m.userId);
    }
  }

  const id = newId('chk');
  const session: CheckinSession = {
    id,
    title,
    location,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(courseId ? { courseId } : {}),
    orgIds: targetOrgIds,
    deviceId: device.id,
    deviceSnapshot: {
      uuid: device.uuid,
      major: device.major,
      minor: device.minor,
      name: device.name,
    },
    teacherId: actorId,
    startAt,
    onTimeDeadline,
    endAt,
    participantSnapshot: [...participantSet].sort(),
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
  };

  await db.collection('checkinSessions').doc(id).set({
    data: session as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'checkin.session.create',
    scopeType: courseId ? 'course' : 'organization',
    scopeId: courseId ?? targetOrgIds[0],
    targetId: id,
    after: session,
    createdAt: ts,
  });

  return session;
}

/**
 * 查询考勤场次实时明细：
 * 截止后未到名单由参与快照（participantSnapshot）动态减去已签到与已准假计算。
 */
export async function getCheckinSessionDetail(
  db: CheckinDatabase,
  actorId: string,
  sessionId: string
): Promise<CheckinSessionDetail> {
  await requireActiveCheckinUser(db, actorId);
  const id = assertNonEmptyString(sessionId, 'sessionId');

  const sessionRes = await db.collection('checkinSessions').doc(id).get();
  const session = sessionRes.data as CheckinSession | undefined;
  if (!session) {
    throw new Error(`CheckinSession ${id} not found`);
  }

  const [recordsRes, leavesRes] = await Promise.all([
    db.collection('checkinRecords').where({ sessionId: id }).limit(1000).get(),
    db.collection('leaveRequests').where({ sessionId: id }).limit(1000).get(),
  ]);

  const records = recordsRes.data as CheckinRecord[];
  const leaves = leavesRes.data as CheckinLeaveRecordLike[];

  const onTimeSet = new Set<string>();
  const lateSet = new Set<string>();
  for (const r of records) {
    if (r.status === 'on_time') onTimeSet.add(r.userId);
    else if (r.status === 'late') lateSet.add(r.userId);
  }

  const approvedLeaveSet = new Set<string>();
  for (const l of leaves) {
    if (l.status === 'approved' && !onTimeSet.has(l.userId) && !lateSet.has(l.userId)) {
      approvedLeaveSet.add(l.userId);
    }
  }

  const absentUserIds = session.participantSnapshot.filter(
    (uid) => !onTimeSet.has(uid) && !lateSet.has(uid) && !approvedLeaveSet.has(uid)
  );

  return {
    session,
    counts: {
      totalParticipants: session.participantSnapshot.length,
      onTimeCount: onTimeSet.size,
      lateCount: lateSet.size,
      leaveCount: approvedLeaveSet.size,
      absentCount: absentUserIds.length,
    },
    onTimeUserIds: [...onTimeSet],
    lateUserIds: [...lateSet],
    approvedLeaveUserIds: [...approvedLeaveSet],
    absentUserIds,
    records,
    leaves,
  };
}

/**
 * 列出考勤场次。
 */
export async function listCheckinSessions(
  db: CheckinDatabase,
  actorId: string,
  filter: { courseId?: string; status?: 'active' | 'closed' } = {}
): Promise<CheckinSession[]> {
  await requireActiveCheckinUser(db, actorId);
  const query: Record<string, unknown> = {};
  if (filter.courseId) query.courseId = filter.courseId;
  if (filter.status) query.status = filter.status;
  const res = await db.collection('checkinSessions').where(query).limit(500).get();
  return (res.data as CheckinSession[]).sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * 学生端「我的考勤」：仅返回参与快照包含当前学生的考勤场次及其本人打卡/请假状态。
 */
export async function listMyCheckinSessions(db: CheckinDatabase, actorId: string) {
  await requireActiveCheckinUser(db, actorId);
  const [sessionsRes, recordsRes, leavesRes] = await Promise.all([
    db.collection('checkinSessions').where({}).limit(500).get(),
    db.collection('checkinRecords').where({ userId: actorId }).limit(500).get(),
    db.collection('leaveRequests').where({ userId: actorId }).limit(500).get(),
  ]);

  const recordBySession = new Map<string, CheckinRecord>();
  for (const r of recordsRes.data as CheckinRecord[]) {
    recordBySession.set(r.sessionId, r);
  }
  const leaveBySession = new Map<string, CheckinLeaveRecordLike>();
  for (const l of leavesRes.data as CheckinLeaveRecordLike[]) {
    leaveBySession.set(l.sessionId, l);
  }

  return (sessionsRes.data as CheckinSession[])
    .filter((s) => s.participantSnapshot.includes(actorId))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((s) => ({
      ...s,
      myRecord: recordBySession.get(s.id) ?? null,
      myLeave: leaveBySession.get(s.id) ?? null,
    }));
}
