import { callCommand } from '../services/cloud';

export interface MpUser {
  id: string;
  accountNo?: string;
  studentNo?: string;
  name: string;
  baseRole: string;
  mustChangePassword?: boolean;
}

export interface MpScopedGrant {
  grantId: string;
  scopeType: 'platform' | 'organization' | 'course';
  scopeId: string;
  scopeName?: string;
  presetKey?: string;
  permissions: string[];
  expiresAt?: number | null;
}

export interface MpSessionProfile {
  user: MpUser;
  scopedGrants: MpScopedGrant[];
  capabilities: string[];
  navMenus: string[];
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

export type WechatLoginResponse =
  | { bound: true; sessionProfile: MpSessionProfile }
  | { bound: false };

export interface BindWechatResponse {
  bound: true;
  mustChangePassword: boolean;
  sessionProfile: MpSessionProfile;
}

const SESSION_PROFILE_KEY = 'qingning_session_profile';
const USER_ID_KEY = 'qingning_user_id';

export function getCachedSessionProfile(): MpSessionProfile | null {
  try {
    const raw = wx.getStorageSync(SESSION_PROFILE_KEY) as MpSessionProfile | undefined;
    return raw && raw.user?.id ? raw : null;
  } catch {
    return null;
  }
}

export function setCachedSessionProfile(profile: MpSessionProfile): void {
  wx.setStorageSync(SESSION_PROFILE_KEY, profile);
  wx.setStorageSync(USER_ID_KEY, profile.user.id);
}

export function clearCachedSessionProfile(): void {
  wx.removeStorageSync(SESSION_PROFILE_KEY);
  wx.removeStorageSync(USER_ID_KEY);
}

async function callSvcCore<T>(
  action: string,
  payload: Record<string, unknown> = {},
  userId?: string
): Promise<T> {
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

export function loginByWechat(): Promise<WechatLoginResponse> {
  return callSvcCore<WechatLoginResponse>('auth.loginByWechat');
}

export function bindWechat(accountNo: string, password: string): Promise<BindWechatResponse> {
  return callSvcCore<BindWechatResponse>('auth.bindWechat', { accountNo, password });
}

export function unbindWechat(userId: string): Promise<{ unbound: true; userId: string }> {
  return callSvcCore<{ unbound: true; userId: string }>('auth.unbindWechat', {}, userId);
}

export function changePassword(
  userId: string,
  oldPassword: string | undefined,
  newPassword: string
): Promise<{ changed: true; sessionProfile: MpSessionProfile }> {
  return callSvcCore<{ changed: true; sessionProfile: MpSessionProfile }>(
    'auth.changePassword',
    { ...(oldPassword !== undefined ? { oldPassword } : {}), newPassword },
    userId
  );
}

export function getSessionProfile(userId: string): Promise<MpSessionProfile> {
  return callSvcCore<MpSessionProfile>('auth.getSessionProfile', {}, userId);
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
  return callSvcCore<{ status: string }>('auth.qrConfirm', { challengeId }, userId);
}
