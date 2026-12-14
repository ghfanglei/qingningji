import {
  assertNonEmptyString,
  PERMISSION_CODES,
  PermissionDeniedError,
  requirePermission,
  writeAuditLog,
  type CheckinRecord,
  type CheckinStatus,
  type Course,
} from '@qingning/shared';
import type { CheckinDatabase } from './db';
import { loadCheckinPermissionContext, requireActiveCheckinUser } from './permission-context';
import type { CheckinSession } from './session-service';

export interface ExtendedCheckinRecord extends CheckinRecord {
  source: 'ibeacon' | 'manual_supplement';
  correctedBy?: string;
  reason?: string;
  updatedAt: number;
}

export interface SubmitBeaconCheckinInput {
  sessionId: string;
  uuid: string;
  major: number;
  minor: number;
}

export interface ManualSupplementCheckinInput {
  sessionId: string;
  targetUserId: string;
  status: 'on_time' | 'late';
  reason: string;
}

export function checkinRecordDocId(sessionId: string, userId: string): string {
  return `${sessionId}__${userId}`;
}

/**
 * 学生近场 iBeacon 打卡：
 * - 校验微信身份与活跃状态
 * - 校验参与学生快照（不可篡改）
 * - 校验 iBeacon UUID/Major/Minor 参数
 * - 按服务端时间判定 on_time 或 late
 * - 依托 sessionId__userId 唯一主键与事务防 60-100 人并发重复写入
 */
export async function submitBeaconCheckin(
  db: CheckinDatabase,
  actorId: string,
  input: SubmitBeaconCheckinInput,
  now: () => number = Date.now
): Promise<{ alreadyCheckedIn: boolean; record: ExtendedCheckinRecord }> {
  await requireActiveCheckinUser(db, actorId);

  const sessionId = assertNonEmptyString(input.sessionId, 'sessionId');
  const uuid = assertNonEmptyString(input.uuid, 'uuid').toUpperCase();
  const major = Number(input.major);
  const minor = Number(input.minor);

  const sessionRes = await db.collection('checkinSessions').doc(sessionId).get();
  const session = sessionRes.data as CheckinSession | undefined;
  if (!session) {
    throw new Error(`CheckinSession ${sessionId} not found`);
  }
  if (session.status !== 'active') {
    throw new PermissionDeniedError('Checkin session is closed', 403, 'SESSION_CLOSED');
  }

  // 校验是否在发布瞬间冻结的参与快照中
  if (!session.participantSnapshot.includes(actorId)) {
    throw new PermissionDeniedError(
      'User is not in the participant snapshot for this checkin session',
      403,
      'NOT_IN_PARTICIPANT_SNAPSHOT'
    );
  }

  // 校验 iBeacon 广播参数
  if (
    uuid !== session.deviceSnapshot.uuid ||
    major !== session.deviceSnapshot.major ||
    minor !== session.deviceSnapshot.minor
  ) {
    throw new PermissionDeniedError(
      'Scanned iBeacon parameters do not match session device',
      403,
      'BEACON_MISMATCH'
    );
  }

  // 校验服务端时间窗口
  const ts = now();
  if (ts < session.startAt) {
    throw new PermissionDeniedError('Checkin has not started yet', 403, 'CHECKIN_NOT_STARTED');
  }
  if (ts > session.endAt) {
    throw new PermissionDeniedError('Checkin window has ended', 403, 'CHECKIN_ENDED');
  }

  const status: CheckinStatus = ts <= session.onTimeDeadline ? 'on_time' : 'late';
  const docId = checkinRecordDocId(sessionId, actorId);

  return db.runTransaction(async (tx) => {
    const ref = tx.collection('checkinRecords').doc(docId);
    const existingRes = await ref.get();
    if (existingRes.data) {
      return {
        alreadyCheckedIn: true,
        record: existingRes.data as ExtendedCheckinRecord,
      };
    }

    const record: ExtendedCheckinRecord = {
      id: docId,
      sessionId,
      userId: actorId,
      status,
      source: 'ibeacon',
      checkedInAt: ts,
      createdAt: ts,
      updatedAt: ts,
    };

    await ref.set({
      data: record as unknown as Record<string, unknown>,
    });

    return {
      alreadyCheckedIn: false,
      record,
    };
  });
}

/**
 * 应急人工补签 / 考勤更正：
 * 教师现场遇信标失效可执行人工补签（必填原因、禁止自审、写审计日志）。
 */
export async function manualSupplementCheckin(
  db: CheckinDatabase,
  actorId: string,
  input: ManualSupplementCheckinInput,
  now: () => number = Date.now
): Promise<ExtendedCheckinRecord> {
  const sessionId = assertNonEmptyString(input.sessionId, 'sessionId');
  const targetUserId = assertNonEmptyString(input.targetUserId, 'targetUserId');
  const reason = assertNonEmptyString(input.reason, 'reason');
  const status: CheckinStatus = input.status === 'late' ? 'late' : 'on_time';

  const sessionRes = await db.collection('checkinSessions').doc(sessionId).get();
  const session = sessionRes.data as CheckinSession | undefined;
  if (!session) {
    throw new Error(`CheckinSession ${sessionId} not found`);
  }

  if (!session.participantSnapshot.includes(targetUserId)) {
    throw new Error(`Target user ${targetUserId} is not in session participantSnapshot`);
  }

  let course: Course | undefined;
  if (session.courseId) {
    const courseRes = await db.collection('courses').doc(session.courseId).get();
    course = courseRes.data as Course | undefined;
  }

  const ts = now();
  const ctx = await loadCheckinPermissionContext(db, actorId, {
    courseTeacherId: course?.teacherId ?? session.teacherId,
    courseStatus: course?.status,
    now: ts,
  });

  const scopeType = session.courseId ? 'course' : 'organization';
  const scopeId = session.courseId ?? session.orgIds[0];

  requirePermission(ctx, {
    permission: PERMISSION_CODES.CHECKIN_RECORD_CORRECT,
    scopeType,
    scopeId,
    targetUserId,
    isWrite: true,
  });

  const docId = checkinRecordDocId(sessionId, targetUserId);
  const ref = db.collection('checkinRecords').doc(docId);
  const existing = (await ref.get()).data as ExtendedCheckinRecord | undefined;

  const updated: ExtendedCheckinRecord = {
    id: docId,
    sessionId,
    userId: targetUserId,
    status,
    source: 'manual_supplement',
    correctedBy: actorId,
    reason,
    checkedInAt: existing?.checkedInAt ?? ts,
    createdAt: existing?.createdAt ?? ts,
    updatedAt: ts,
  };

  await ref.set({
    data: updated as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'checkin.record.manual_supplement',
    scopeType,
    scopeId,
    targetId: targetUserId,
    before: existing ?? null,
    after: updated,
    reason,
    createdAt: ts,
  });

  return updated;
}
