import { callCommand } from '../services/cloud';

export interface MpUser {
  id: string;
  studentNo?: string;
  name: string;
  baseRole: string;
}

export interface MpOrganization {
  id: string;
  name: string;
  category: string;
}

export interface MpCourse {
  id: string;
  name: string;
  semester: string;
  status: string;
}

export interface MyScopeResponse {
  user: MpUser;
  organizations: MpOrganization[];
  courses: MpCourse[];
}

export interface SilentLoginResponse {
  user: MpUser;
  isNewUser: boolean;
  unionIdPending: boolean;
}

async function callSvcCore<T>(action: string, payload: Record<string, unknown> = {}, userId?: string): Promise<T> {
  const res = await callCommand('svc-core', {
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

export function silentLogin(): Promise<SilentLoginResponse> {
  return callSvcCore<SilentLoginResponse>('auth.silentLogin');
}

export function claimStudentIdentity(
  userId: string,
  studentNo: string,
  name: string
): Promise<MyScopeResponse> {
  return callSvcCore<MyScopeResponse>('core.user.claim', { studentNo, name }, userId);
}

export interface MpCheckinSessionSummary {
  id: string;
  title: string;
  location?: string;
  dueAt?: number;
}

export interface MpTaskSummary {
  id: string;
  category: string;
  title: string;
}

export interface DailyTodosResponse {
  user: MpUser;
  organizations: MpOrganization[];
  courses: MpCourse[];
  pendingCheckins: MpCheckinSessionSummary[];
  pendingTasks: MpTaskSummary[];
}

export function getMyScope(userId: string): Promise<MyScopeResponse> {
  return callSvcCore<MyScopeResponse>('core.user.myScope', {}, userId);
}

export function getDailyTodos(userId: string): Promise<DailyTodosResponse> {
  return callSvcCore<DailyTodosResponse>('core.todo.daily', {}, userId);
}

export function confirmWebLogin(
  userId: string,
  challengeId: string
): Promise<{ status: string }> {
  return callSvcCore<{ status: string }>('auth.web.confirm', { challengeId }, userId);
}
