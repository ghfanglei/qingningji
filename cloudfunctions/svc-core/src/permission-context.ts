import {
  PERMISSION_CODES,
  PermissionDeniedError,
  type CourseStatus,
  type PermissionContext,
  type PermissionGrant,
  type User,
} from '@qingning/shared';
import type { CoreDatabase } from './db';

export interface LoadPermissionContextOptions {
  courseTeacherId?: string;
  courseStatus?: CourseStatus;
  now?: number;
}

const TEACHER_PLATFORM_PERMISSIONS = [
  PERMISSION_CODES.ORG_CREATE,
  PERMISSION_CODES.ORG_READ,
  PERMISSION_CODES.COURSE_CREATE,
  PERMISSION_CODES.COURSE_READ,
];

/**
 * 从数据库加载操作人的用户档案与有效权限授权，构建统一鉴权上下文。
 * 授课教师默认具备平台级建组/建课基础能力；系统管理员由 requirePermission 直通。
 */
export async function loadPermissionContext(
  db: CoreDatabase,
  userId: string,
  options: LoadPermissionContextOptions = {}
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
      id: `virtual_teacher_platform_${user.id}`,
      userId: user.id,
      scopeType: 'platform',
      scopeId: 'platform',
      permissions: TEACHER_PLATFORM_PERMISSIONS,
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
 * 校验当前请求方为已登录且状态正常的活跃用户。
 */
export async function requireActiveUser(db: CoreDatabase, userId: string): Promise<User> {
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

/**
 * 校验用户是否具备登录网页端管理后台的权限：
 * 仅系统管理员、教师，或拥有有效 permissionGrants（未撤销且未过期）的已审核账号可登录。
 */
export async function assertWebAdminAccess(
  db: CoreDatabase,
  userId: string,
  now = Date.now()
): Promise<User> {
  const user = await requireActiveUser(db, userId);
  if (user.baseRole === 'system_admin' || user.baseRole === 'teacher') {
    return user;
  }

  const grantRes = await db
    .collection('permissionGrants')
    .where({ userId })
    .limit(50)
    .get();
  const hasActiveGrant = (grantRes.data as PermissionGrant[]).some(
    (g) => g.revokedAt == null && (g.expiresAt == null || g.expiresAt > now) && g.permissions.length > 0
  );

  if (!hasActiveGrant) {
    throw new PermissionDeniedError(
      '当前账号暂无网页端管理权限，请联系管理员审核授权',
      403,
      'WEB_LOGIN_FORBIDDEN'
    );
  }
  return user;
}
