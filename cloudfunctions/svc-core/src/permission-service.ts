import { randomUUID } from 'node:crypto';
import {
  ALL_PERMISSION_CODES,
  assertGrantSubset,
  assertNonEmptyString,
  expandRolePresetPermissions,
  PERMISSION_CODES,
  PermissionDeniedError,
  requirePermission,
  writeAuditLog,
  type Course,
  type CourseOrg,
  type Organization,
  type OrgMember,
  type PermissionGrant,
  type PermissionScopeType,
  type RolePresetKey,
  type User,
} from '@qingning/shared';
import type { CoreDatabase } from './db';
import { loadPermissionContext, requireActiveUser } from './permission-context';

export interface GrantMemberPermissionsInput {
  userId: string;
  scopeType: PermissionScopeType;
  scopeId: string;
  permissions: string[];
  presetKey?: RolePresetKey | string;
  expiresAt?: number | null;
  reason?: string;
}

export interface RevokePermissionGrantInput {
  grantId: string;
  reason?: string;
}

export interface ScopeMemberWithGrants {
  userId: string;
  name: string;
  studentNo?: string;
  baseRole: string;
  roleLabel?: string;
  grants: PermissionGrant[];
}

const VALID_PERM_SET = new Set<string>(ALL_PERMISSION_CODES);

const TEACHER_COURSE_ASSIGNABLE_PERMISSIONS: readonly string[] = [
  PERMISSION_CODES.COURSE_READ,
  PERMISSION_CODES.COURSE_UPDATE,
  PERMISSION_CODES.COURSE_PERMISSION_GRANT,
  PERMISSION_CODES.CHECKIN_DEVICE_MANAGE,
  PERMISSION_CODES.CHECKIN_SESSION_CREATE,
  PERMISSION_CODES.CHECKIN_SESSION_READ,
  PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
  PERMISSION_CODES.CHECKIN_RECORD_CORRECT,
  PERMISSION_CODES.TASK_CREATE,
  PERMISSION_CODES.TASK_READ,
  PERMISSION_CODES.TASK_GRADE,
  PERMISSION_CODES.TASK_RETURN,
  PERMISSION_CODES.STATS_READ,
  PERMISSION_CODES.STATS_EXPORT,
  PERMISSION_CODES.REVIEW_PROFILE_APPROVE,
  PERMISSION_CODES.REVIEW_AI_INVOKE,
  PERMISSION_CODES.REVIEW_AI_CONFIRM,
];

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

async function resolveScopeAndContext(
  db: CoreDatabase,
  actorId: string,
  scopeType: PermissionScopeType,
  scopeId: string,
  now: number
) {
  let course: Course | undefined;
  let org: Organization | undefined;

  if (scopeType === 'course') {
    const res = await db.collection('courses').doc(scopeId).get();
    course = res.data as Course | undefined;
    if (!course) {
      throw new Error(`Course ${scopeId} not found`);
    }
  } else if (scopeType === 'organization') {
    const res = await db.collection('organizations').doc(scopeId).get();
    org = res.data as Organization | undefined;
    if (!org) {
      throw new Error(`Organization ${scopeId} not found`);
    }
  }

  const ctx = await loadPermissionContext(db, actorId, {
    courseTeacherId: course?.teacherId,
    courseStatus: course?.status,
    now,
  });

  return { ctx, course, org };
}

function getGranterPermissions(
  ctx: Awaited<ReturnType<typeof loadPermissionContext>>,
  scopeType: PermissionScopeType,
  scopeId: string,
  course: Course | undefined,
  now: number
): string[] {
  if (ctx.user?.baseRole === 'system_admin') {
    return [...ALL_PERMISSION_CODES];
  }
  if (scopeType === 'course' && ctx.user?.baseRole === 'teacher' && course?.teacherId === ctx.userId) {
    return [...TEACHER_COURSE_ASSIGNABLE_PERMISSIONS];
  }

  const activeGrants = (ctx.grants ?? []).filter(
    (g) =>
      g.userId === ctx.userId &&
      g.scopeType === scopeType &&
      g.scopeId === scopeId &&
      g.revokedAt == null &&
      (g.expiresAt == null || g.expiresAt > now)
  );
  const perms = new Set<string>();
  for (const grant of activeGrants) {
    for (const perm of grant.permissions) {
      perms.add(perm);
    }
  }
  return [...perms];
}

/**
 * 为组织/课程成员授予组合原子权限（支持设置有效期，强制执行防越权转授校验并写审计日志）。
 */
export async function grantMemberPermissions(
  db: CoreDatabase,
  actorId: string,
  input: GrantMemberPermissionsInput,
  now: () => number = Date.now
): Promise<PermissionGrant> {
  const targetUserId = assertNonEmptyString(input.userId, 'userId');
  const scopeId = assertNonEmptyString(input.scopeId, 'scopeId');
  if (
    input.scopeType !== 'platform' &&
    input.scopeType !== 'organization' &&
    input.scopeType !== 'course'
  ) {
    throw new Error('scopeType must be platform, organization, or course');
  }

  const rawPerms =
    input.permissions.length > 0
      ? input.permissions
      : input.presetKey
        ? expandRolePresetPermissions(input.presetKey as RolePresetKey)
        : [];
  const permissions = [...new Set(rawPerms.map((p) => p.trim()).filter(Boolean))];
  if (permissions.length === 0) {
    throw new Error('At least one permission must be selected');
  }
  const invalid = permissions.filter((p) => !VALID_PERM_SET.has(p));
  if (invalid.length > 0) {
    throw new Error(`Invalid permission code(s): ${invalid.join(', ')}`);
  }

  const ts = now();
  const { ctx, course } = await resolveScopeAndContext(
    db,
    actorId,
    input.scopeType,
    scopeId,
    ts
  );

  const requiredPerm =
    input.scopeType === 'platform'
      ? PERMISSION_CODES.PLATFORM_ADMIN_MANAGE
      : input.scopeType === 'organization'
        ? PERMISSION_CODES.ORG_PERMISSION_GRANT
        : PERMISSION_CODES.COURSE_PERMISSION_GRANT;

  requirePermission(ctx, {
    permission: requiredPerm,
    scopeType: input.scopeType,
    scopeId,
    isWrite: true,
  });

  // 第 5 步：防越权转授校验
  const granterPerms = getGranterPermissions(ctx, input.scopeType, scopeId, course, ts);
  assertGrantSubset(granterPerms, permissions);

  const targetUserRes = await db.collection('users').doc(targetUserId).get();
  if (!targetUserRes.data) {
    throw new Error(`Target user ${targetUserId} not found`);
  }

  const expiresAt = input.expiresAt === undefined ? null : input.expiresAt;
  if (expiresAt !== null && (!Number.isFinite(expiresAt) || expiresAt <= ts)) {
    throw new Error('expiresAt must be a future timestamp or null');
  }

  const grantId = newId('grant');
  const grant: PermissionGrant = {
    id: grantId,
    userId: targetUserId,
    scopeType: input.scopeType,
    scopeId,
    ...(input.presetKey ? { presetKey: input.presetKey } : {}),
    permissions,
    grantedBy: actorId,
    expiresAt,
    revokedAt: null,
    createdAt: ts,
    updatedAt: ts,
  };

  await db.collection('permissionGrants').doc(grantId).set({
    data: grant as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'permission.grant',
    scopeType: input.scopeType,
    scopeId,
    targetId: targetUserId,
    after: grant,
    reason: input.reason?.trim() || undefined,
    createdAt: ts,
  });

  return grant;
}

/**
 * 一键回收权限授权（写审计日志）。
 */
export async function revokePermissionGrant(
  db: CoreDatabase,
  actorId: string,
  input: RevokePermissionGrantInput,
  now: () => number = Date.now
): Promise<PermissionGrant> {
  const grantId = assertNonEmptyString(input.grantId, 'grantId');
  const grantRes = await db.collection('permissionGrants').doc(grantId).get();
  const existing = grantRes.data as PermissionGrant | undefined;
  if (!existing) {
    throw new Error(`PermissionGrant ${grantId} not found`);
  }

  const ts = now();
  const { ctx } = await resolveScopeAndContext(
    db,
    actorId,
    existing.scopeType,
    existing.scopeId,
    ts
  );

  const requiredPerm =
    existing.scopeType === 'platform'
      ? PERMISSION_CODES.PLATFORM_ADMIN_MANAGE
      : existing.scopeType === 'organization'
        ? PERMISSION_CODES.ORG_PERMISSION_GRANT
        : PERMISSION_CODES.COURSE_PERMISSION_GRANT;

  requirePermission(ctx, {
    permission: requiredPerm,
    scopeType: existing.scopeType,
    scopeId: existing.scopeId,
    isWrite: true,
  });

  if (existing.revokedAt != null) {
    return existing;
  }

  const revoked: PermissionGrant = {
    ...existing,
    revokedAt: ts,
    updatedAt: ts,
  };

  await db.collection('permissionGrants').doc(grantId).set({
    data: revoked as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'permission.revoke',
    scopeType: existing.scopeType,
    scopeId: existing.scopeId,
    targetId: existing.userId,
    before: existing,
    after: revoked,
    reason: input.reason?.trim() || undefined,
    createdAt: ts,
  });

  return revoked;
}

/**
 * 查询指定组织或课程下的成员列表及其权限授权（含生效/过期/已回收状态）。
 */
export async function listScopeMembersWithGrants(
  db: CoreDatabase,
  actorId: string,
  input: { scopeType: PermissionScopeType; scopeId: string },
  now: () => number = Date.now
): Promise<ScopeMemberWithGrants[]> {
  const user = await requireActiveUser(db, actorId);
  if (user.baseRole !== 'system_admin' && user.baseRole !== 'teacher') {
    const ts = now();
    const { ctx } = await resolveScopeAndContext(db, actorId, input.scopeType, input.scopeId, ts);
    requirePermission(ctx, {
      permission:
        input.scopeType === 'platform'
          ? PERMISSION_CODES.PLATFORM_ADMIN_MANAGE
          : input.scopeType === 'organization'
            ? PERMISSION_CODES.ORG_READ
            : PERMISSION_CODES.COURSE_READ,
      scopeType: input.scopeType,
      scopeId: input.scopeId,
      isWrite: false,
    });
  }

  const [usersRes, grantsRes, membersRes] = await Promise.all([
    db.collection('users').where({}).limit(5000).get(),
    db
      .collection('permissionGrants')
      .where({ scopeType: input.scopeType, scopeId: input.scopeId })
      .limit(2000)
      .get(),
    db.collection('orgMembers').where({}).limit(10000).get(),
  ]);

  const userMap = new Map<string, User>();
  for (const u of usersRes.data as User[]) {
    userMap.set(u.id, u);
  }

  const grantsByUser = new Map<string, PermissionGrant[]>();
  for (const g of grantsRes.data as PermissionGrant[]) {
    const list = grantsByUser.get(g.userId) ?? [];
    list.push(g);
    grantsByUser.set(g.userId, list);
  }

  if (input.scopeType === 'platform') {
    return (usersRes.data as User[]).map((u) => ({
      userId: u.id,
      name: u.name || u.accountNo || u.studentNo || u.id,
      studentNo: u.studentNo ?? u.accountNo,
      baseRole: u.baseRole,
      grants: (grantsByUser.get(u.id) ?? []).sort((a, b) => b.createdAt - a.createdAt),
    }));
  }

  const targetOrgIds = new Set<string>();
  if (input.scopeType === 'organization') {
    targetOrgIds.add(input.scopeId);
  } else {
    const bindingsRes = await db
      .collection('courseOrgs')
      .where({ courseId: input.scopeId })
      .limit(500)
      .get();
    for (const b of bindingsRes.data as CourseOrg[]) {
      targetOrgIds.add(b.orgId);
    }
  }

  const seenUserIds = new Set<string>();
  const result: ScopeMemberWithGrants[] = [];

  for (const m of membersRes.data as OrgMember[]) {
    if (!targetOrgIds.has(m.orgId) || seenUserIds.has(m.userId)) continue;
    seenUserIds.add(m.userId);
    const u = userMap.get(m.userId);
    if (!u) continue;
    result.push({
      userId: u.id,
      name: u.name || u.studentNo || u.id,
      studentNo: u.studentNo,
      baseRole: u.baseRole,
      roleLabel: m.roleLabel,
      grants: (grantsByUser.get(u.id) ?? []).sort((a, b) => b.createdAt - a.createdAt),
    });
  }

  return result;
}
