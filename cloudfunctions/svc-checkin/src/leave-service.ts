import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  PERMISSION_CODES,
  PermissionDeniedError,
  requirePermission,
  writeAuditLog,
  type Course,
} from '@qingning/shared';
import type { CheckinDatabase } from './db';
import { loadCheckinPermissionContext, requireActiveCheckinUser } from './permission-context';
import type { CheckinSession } from './session-service';

export interface LeaveRequest {
  id: string;
  sessionId: string;
  userId: string;
  reason: string;
  proofFileIds: string[];
  status: 'pending' | 'approved' | 'rejected';
  reviewedBy?: string;
  reviewedAt?: number;
  reviewRemark?: string;
  createdAt: number;
  updatedAt: number;
}

export interface SubmitLeaveRequestInput {
  sessionId: string;
  reason: string;
  proofFileIds?: string[];
}

export interface ReviewLeaveRequestInput {
  leaveRequestId: string;
  decision: 'approved' | 'rejected';
  reviewRemark?: string;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/**
 * 学生提交请假申请（携带原因与私有证明图）。
 */
export async function submitLeaveRequest(
  db: CheckinDatabase,
  actorId: string,
  input: SubmitLeaveRequestInput,
  now: () => number = Date.now
): Promise<LeaveRequest> {
  await requireActiveCheckinUser(db, actorId);
  const sessionId = assertNonEmptyString(input.sessionId, 'sessionId');
  const reason = assertNonEmptyString(input.reason, 'reason');

  const sessionRes = await db.collection('checkinSessions').doc(sessionId).get();
  const session = sessionRes.data as CheckinSession | undefined;
  if (!session) {
    throw new Error(`CheckinSession ${sessionId} not found`);
  }

  if (!session.participantSnapshot.includes(actorId)) {
    throw new PermissionDeniedError(
      'User is not in the participant snapshot for this checkin session',
      403,
      'NOT_IN_PARTICIPANT_SNAPSHOT'
    );
  }

  const ts = now();
  const id = newId('lv');
  const proofFileIds = Array.isArray(input.proofFileIds)
    ? input.proofFileIds.map((f) => f.trim()).filter(Boolean)
    : [];

  const leave: LeaveRequest = {
    id,
    sessionId,
    userId: actorId,
    reason,
    proofFileIds,
    status: 'pending',
    createdAt: ts,
    updatedAt: ts,
  };

  await db.collection('leaveRequests').doc(id).set({
    data: leave as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'checkin.leave.submit',
    scopeType: session.courseId ? 'course' : 'organization',
    scopeId: session.courseId ?? session.orgIds[0],
    targetId: id,
    after: leave,
    reason,
    createdAt: ts,
  });

  return leave;
}

/**
 * 教师或获授权班干部审批请假（强制防自审，归档课程禁止审批，写审计日志）。
 */
export async function reviewLeaveRequest(
  db: CheckinDatabase,
  actorId: string,
  input: ReviewLeaveRequestInput,
  now: () => number = Date.now
): Promise<LeaveRequest> {
  const leaveRequestId = assertNonEmptyString(input.leaveRequestId, 'leaveRequestId');
  const existingRes = await db.collection('leaveRequests').doc(leaveRequestId).get();
  const existing = existingRes.data as LeaveRequest | undefined;
  if (!existing) {
    throw new Error(`LeaveRequest ${leaveRequestId} not found`);
  }

  const sessionRes = await db.collection('checkinSessions').doc(existing.sessionId).get();
  const session = sessionRes.data as CheckinSession | undefined;
  if (!session) {
    throw new Error(`CheckinSession ${existing.sessionId} not found`);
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

  // 第 4 步：强制防自审（targetUserId === actorId 一律 403）
  requirePermission(ctx, {
    permission: PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
    scopeType,
    scopeId,
    targetUserId: existing.userId,
    isWrite: true,
  });

  if (existing.status !== 'pending') {
    throw new Error(`LeaveRequest ${leaveRequestId} has already been reviewed (${existing.status})`);
  }

  const reviewed: LeaveRequest = {
    ...existing,
    status: input.decision === 'rejected' ? 'rejected' : 'approved',
    reviewedBy: actorId,
    reviewedAt: ts,
    ...(input.reviewRemark?.trim() ? { reviewRemark: input.reviewRemark.trim() } : {}),
    updatedAt: ts,
  };

  await db.collection('leaveRequests').doc(leaveRequestId).set({
    data: reviewed as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'checkin.leave.review',
    scopeType,
    scopeId,
    targetId: existing.userId,
    before: existing,
    after: reviewed,
    reason: input.reviewRemark?.trim() || undefined,
    createdAt: ts,
  });

  return reviewed;
}

/**
 * 列出请假申请。
 */
export async function listLeaveRequests(
  db: CheckinDatabase,
  actorId: string,
  filter: { sessionId?: string; status?: 'pending' | 'approved' | 'rejected' } = {}
): Promise<LeaveRequest[]> {
  await requireActiveCheckinUser(db, actorId);
  const query: Record<string, unknown> = {};
  if (filter.sessionId) query.sessionId = filter.sessionId;
  if (filter.status) query.status = filter.status;
  const res = await db.collection('leaveRequests').where(query).limit(500).get();
  return (res.data as LeaveRequest[]).sort((a, b) => b.createdAt - a.createdAt);
}
