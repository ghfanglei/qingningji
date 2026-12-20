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
  payload: Record<string, unknown> = {}
): Promise<T> {
  const res = await callCommand('svc-checkin', {
    action,
    payload,
  });
  const result = res.result as { ok?: boolean; data?: T; message?: string } | undefined;
  if (!result || result.ok === false) {
    throw new Error(result?.message ?? `调用 ${action} 失败`);
  }
  return result.data as T;
}

export function listMyCheckinSessions(): Promise<MpCheckinSessionItem[]> {
  return callSvcCheckin<MpCheckinSessionItem[]>('checkin.session.mine');
}

export function submitBeaconCheckin(input: {
  sessionId: string;
  uuid: string;
  major: number;
  minor: number;
}): Promise<{ alreadyCheckedIn: boolean; record: { status: string } }> {
  return callSvcCheckin('checkin.record.submit', input);
}

export function submitLeaveRequest(input: {
  sessionId: string;
  reason: string;
  proofFileIds?: string[];
}): Promise<unknown> {
  return callSvcCheckin('checkin.leave.submit', input);
}

export function listCheckinDevices(status?: string): Promise<MpCheckinDevice[]> {
  return callSvcCheckin<MpCheckinDevice[]>('checkin.device.list', status ? { status } : {});
}

export function createCheckinSession(input: {
  title: string;
  location: string;
  courseId?: string;
  orgIds?: string[];
  deviceId: string;
  startAt: number;
  onTimeDeadline: number;
  endAt: number;
}): Promise<MpCheckinSessionItem> {
  return callSvcCheckin<MpCheckinSessionItem>('checkin.session.create', input);
}

export function listCheckinSessions(): Promise<MpCheckinSessionItem[]> {
  return callSvcCheckin<MpCheckinSessionItem[]>('checkin.session.list');
}

export function getCheckinSessionDetail(sessionId: string): Promise<MpSessionDetail> {
  return callSvcCheckin<MpSessionDetail>('checkin.session.detail', { sessionId });
}

export function manualSupplementCheckin(input: {
  sessionId: string;
  targetUserId: string;
  status: 'on_time' | 'late';
  reason: string;
}): Promise<unknown> {
  return callSvcCheckin('checkin.record.supplement', input);
}
