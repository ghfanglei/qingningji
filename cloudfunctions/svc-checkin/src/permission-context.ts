import {
  PERMISSION_CODES,
  PermissionDeniedError,
  type CourseStatus,
  type PermissionContext,
  type PermissionGrant,
  type User,
} from '@qingning/shared';
import type { CheckinDatabase } from './db';

export interface LoadCheckinPermissionOptions {
  courseTeacherId?: string;
  courseStatus?: CourseStatus;
  now?: number;
}

const TEACHER_CHECKIN_PLATFORM_PERMISSIONS = [
  PERMISSION_CODES.CHECKIN_DEVICE_MANAGE,
  PERMISSION_CODES.CHECKIN_SESSION_CREATE,
  PERMISSION_CODES.CHECKIN_SESSION_READ,
];

/**
 * 加载考勤服务所需的用户档案与权限上下文。
 */
export async function loadCheckinPermissionContext(
  db: CheckinDatabase,
  userId: string,
  options: LoadCheckinPermissionOptions = {}
): Promise<PermissionContext> {
  const now = options.now ?? Date.now();
  if (!userId) {
    return { userId: '', user: null, grants: [], now };
  }

  const userRes = await db.collection('users').doc(userId).get();
  const user = (userRes.data as User | undefined) ?? null;
  if (!user) {
    return { userId, user: null, grants: [], now };
  }

  const grantRes = await db
    .collection('permissionGrants')
    .where({ userId })
    .limit(200)
    .get();
  const grants = [...(grantRes.data as PermissionGrant[])];

  if (user.baseRole === 'teacher') {
    grants.push({
      id: `virtual_teacher_checkin_${user.id}`,
      userId: user.id,
      scopeType: 'platform',
      scopeId: 'platform',
      permissions: TEACHER_CHECKIN_PLATFORM_PERMISSIONS,
      grantedBy: 'system',
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  }

  return {
    userId,
    user,
    grants,
    courseTeacherId: options.courseTeacherId,
    courseStatus: options.courseStatus,
    now,
  };
}

/**
 * 校验请求方为已登录活跃用户。
 */
export async function requireActiveCheckinUser(
  db: CheckinDatabase,
  userId: string
): Promise<User> {
  if (!userId) {
    throw new PermissionDeniedError('Authenticated user is required', 401, 'UNAUTHENTICATED');
  }
  const userRes = await db.collection('users').doc(userId).get();
  const user = userRes.data as User | undefined;
  if (!user) {
    throw new PermissionDeniedError('Authenticated user is required', 401, 'UNAUTHENTICATED');
  }
  if (user.status !== 'active') {
    throw new PermissionDeniedError('User account is disabled', 403, 'USER_DISABLED');
  }
  return user;
}
