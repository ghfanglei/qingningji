import type {
  CourseStatus,
  PermissionGrant,
  PermissionScopeType,
  User,
} from '../domain/types';
import {
  READ_ONLY_PERMISSIONS,
  SELF_REVIEW_FORBIDDEN_PERMISSIONS,
  type PermissionCode,
} from './codes';

export class PermissionDeniedError extends Error {
  readonly statusCode: 401 | 403;
  readonly code: string;

  constructor(message: string, statusCode: 401 | 403 = 403, code = 'PERMISSION_DENIED') {
    super(message);
    this.name = 'PermissionDeniedError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

export interface PermissionContext {
  userId: string;
  user?: Pick<User, 'id' | 'baseRole' | 'status'> | null;
  grants?: readonly PermissionGrant[];
  ownedCourseIds?: readonly string[];
  courseTeacherId?: string;
  courseStatus?: CourseStatus;
  now?: number;
}

export interface PermissionRequirement {
  permission: PermissionCode | string;
  scopeType: PermissionScopeType;
  scopeId: string;
  targetUserId?: string;
  isWrite?: boolean;
  courseStatus?: CourseStatus;
}

function isGrantActive(grant: PermissionGrant, now: number): boolean {
  if (grant.revokedAt != null) {
    return false;
  }
  if (grant.expiresAt != null && grant.expiresAt <= now) {
    return false;
  }
  return true;
}

/**
 * 第 5 步：防越权转授校验，授出权限必须是授权人自身权限的子集。
 */
export function assertGrantSubset(
  granterPerms: readonly string[],
  requestedPerms: readonly string[]
): void {
  const allowed = new Set(granterPerms);
  const unauthorized = requestedPerms.filter((perm) => !allowed.has(perm));
  if (unauthorized.length > 0) {
    throw new PermissionDeniedError(
      `Cannot grant permissions outside granter scope: ${unauthorized.join(', ')}`,
      403,
      'GRANT_ESCALATION_FORBIDDEN'
    );
  }
}

/**
 * 5 步统一权限守卫引擎：
 * 1. 会话用户存在且状态正常；
 * 2. 写操作若关联已归档（archived）课程一律返回 403；
 * 3. system_admin 直通，授课教师对其本人课程自动具备课程权限，其余合并有效未过期 permissionGrants 判定；
 * 4. 强制防自审：请假审批、考勤更正、任务评分、资料修改审核等动作 targetUserId === ctx.userId 一律返回 403；
 * 5. 配合 assertGrantSubset 防止越权转授。
 */
export function requirePermission(
  ctx: PermissionContext,
  requirement: PermissionRequirement
): void {
  const now = ctx.now ?? Date.now();

  // 1. 会话用户存在且状态正常
  if (!ctx.user || !ctx.userId || ctx.user.id !== ctx.userId) {
    throw new PermissionDeniedError('Authenticated user is required', 401, 'UNAUTHENTICATED');
  }
  if (ctx.user.status !== 'active') {
    throw new PermissionDeniedError('User account is disabled', 403, 'USER_DISABLED');
  }

  // 2. 写操作若关联已归档（archived）课程一律返回 403
  const isWrite = requirement.isWrite ?? !READ_ONLY_PERMISSIONS.has(requirement.permission);
  const effectiveCourseStatus = requirement.courseStatus ?? ctx.courseStatus;
  if (isWrite && effectiveCourseStatus === 'archived') {
    throw new PermissionDeniedError(
      'Write operation is forbidden on archived course',
      403,
      'COURSE_ARCHIVED'
    );
  }

  // 3. system_admin 直通；授课教师对其本人课程自动具备课程权限；其余合并有效未过期 permissionGrants 判定
  let authorized = false;

  if (ctx.user.baseRole === 'system_admin') {
    authorized = true;
  } else if (
    requirement.scopeType === 'course' &&
    ctx.user.baseRole === 'teacher' &&
    (ctx.ownedCourseIds?.includes(requirement.scopeId) || ctx.courseTeacherId === ctx.userId)
  ) {
    authorized = true;
  } else {
    const grants = ctx.grants ?? [];
    authorized = grants.some(
      (grant) =>
        grant.userId === ctx.userId &&
        grant.scopeType === requirement.scopeType &&
        grant.scopeId === requirement.scopeId &&
        isGrantActive(grant, now) &&
        grant.permissions.includes(requirement.permission)
    );
  }

  if (!authorized) {
    throw new PermissionDeniedError(
      `Missing permission ${requirement.permission} on ${requirement.scopeType}:${requirement.scopeId}`,
      403,
      'PERMISSION_DENIED'
    );
  }

  // 4. 强制防自审
  if (
    requirement.targetUserId &&
    requirement.targetUserId === ctx.userId &&
    SELF_REVIEW_FORBIDDEN_PERMISSIONS.has(requirement.permission)
  ) {
    throw new PermissionDeniedError(
      `Self-review is forbidden for permission ${requirement.permission}`,
      403,
      'SELF_REVIEW_FORBIDDEN'
    );
  }
}
