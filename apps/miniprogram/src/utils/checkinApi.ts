import { callCommand } from '../services/cloud';

export interface MpCheckinDevice {
  id: string;
  name: string;
  uuid: string;
  major: number;
  minor: number;
  status: 'pending' | 'approved' | 'rejected' | 'disabled';
}

export interface MpCheckinSessionItem {
  id: string;
  title: string;
  location: string;
  courseId?: string;
  orgIds: string[];
  deviceSnapshot: {
    uuid: string;
    major: number;
    minor: number;
    name: string;
  };
  startAt: number;
  onTimeDeadline: number;
  endAt: number;
  participantSnapshot: string[];
  status: 'active' | 'closed';
  myRecord?: { status: string; checkedInAt?: number } | null;
  myLeave?: { status: 'pending' | 'approved' | 'rejected' } | null;
}

export interface MpSessionDetail {
  session: MpCheckinSessionItem;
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
}

async function callSvcCheckin<T>(
  action: string,
  payload: Record<string, unknown> = {},
  userId?: string
): Promise<T> {
  const res = await callCommand('svc-checkin', {
    action,
    payload,
    ...(userId ? { userId } : {}),
  });
  const result = res.result as { ok?: boolean; data?: T; message?: string } | undefined;
  if (!result || result.ok === false) {
    throw new Error(result?.message ?? `调用 ${action} 失败`);
  }
  return result.data as T;
}

export function listMyCheckinSessions(userId: string): Promise<MpCheckinSessionItem[]> {
  return callSvcCheckin<MpCheckinSessionItem[]>('checkin.session.mine', {}, userId);
}

export function submitBeaconCheckin(
  userId: string,
  input: { sessionId: string; uuid: string; major: number; minor: number }
): Promise<{ alreadyCheckedIn: boolean; record: { status: string } }> {
  return callSvcCheckin('checkin.record.submit', input, userId);
}

export function submitLeaveRequest(
  userId: string,
  input: { sessionId: string; reason: string; proofFileIds?: string[] }
): Promise<unknown> {
  return callSvcCheckin('checkin.leave.submit', input, userId);
}

export function listCheckinDevices(userId: string, status?: string): Promise<MpCheckinDevice[]> {
  return callSvcCheckin<MpCheckinDevice[]>(
    'checkin.device.list',
    status ? { status } : {},
    userId
  );
}

export function createCheckinSession(
  userId: string,
  input: {
    title: string;
    location: string;
    courseId?: string;
    orgIds?: string[];
    deviceId: string;
    startAt: number;
    onTimeDeadline: number;
    endAt: number;
  }
): Promise<MpCheckinSessionItem> {
  return callSvcCheckin<MpCheckinSessionItem>('checkin.session.create', input, userId);
}

export function listCheckinSessions(userId: string): Promise<MpCheckinSessionItem[]> {
  return callSvcCheckin<MpCheckinSessionItem[]>('checkin.session.list', {}, userId);
}

export function getCheckinSessionDetail(
  userId: string,
  sessionId: string
): Promise<MpSessionDetail> {
  return callSvcCheckin<MpSessionDetail>('checkin.session.detail', { sessionId }, userId);
}

export function manualSupplementCheckin(
  userId: string,
  input: { sessionId: string; targetUserId: string; status: 'on_time' | 'late'; reason: string }
): Promise<unknown> {
  return callSvcCheckin('checkin.record.supplement', input, userId);
}
