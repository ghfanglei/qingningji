import type {
  PermissionGrant,
  SafeUser,
  ScopedGrantSummary,
  SessionProfile,
  User,
} from '../domain/types';
import { PERMISSION_CODES } from './codes';

export interface ComputeSessionProfileOptions {
  now?: number;
  scopeNames?: Record<string, string>;
}

export function sanitizeUser(user: User): SafeUser {
  const { passwordHash: _ph, passwordSalt: _ps, ...safe } = user;
  return safe;
}

function isActiveGrant(grant: PermissionGrant, now: number): boolean {
  if (grant.revokedAt != null) {
    return false;
  }
  if (grant.expiresAt != null && grant.expiresAt <= now) {
    return false;
  }
  return Array.isArray(grant.permissions) && grant.permissions.length > 0;
}

/**
 * 纯函数：根据用户基础角色与有效未过期授权，统一计算前端与小程序的 capabilities 与 navMenus。
 * 严格保证 svc-agent（agent:workbench）仅限 baseRole === 'teacher'。
 */
export function computeSessionProfile(
  user: User,
  activeGrants: readonly PermissionGrant[],
  options: ComputeSessionProfileOptions = {}
): SessionProfile {
  const now = options.now ?? Date.now();
  const scopeNames = options.scopeNames ?? {};
  const safeUser = sanitizeUser(user);

  const validGrants = activeGrants.filter((g) => g.userId === user.id && isActiveGrant(g, now));

  const scopedGrants: ScopedGrantSummary[] = validGrants.map((g) => ({
    grantId: g.id,
    scopeType: g.scopeType,
    scopeId: g.scopeId,
    scopeName: scopeNames[`${g.scopeType}:${g.scopeId}`] ?? scopeNames[g.scopeId],
    presetKey: g.presetKey,
    permissions: [...g.permissions],
    expiresAt: g.expiresAt ?? null,
  }));

  const grantedPerms = new Set<string>();
  for (const g of validGrants) {
    for (const p of g.permissions) {
      grantedPerms.add(p);
    }
  }

  const capabilities = new Set<string>();
  const navMenus: string[] = [];
  const addMenu = (key: string) => {
    if (!navMenus.includes(key)) {
      navMenus.push(key);
    }
  };

  if (user.baseRole === 'system_admin') {
    [
      'platform:admin',
      'user:manage',
      'org:manage',
      'course:manage',
      'roster:manage',
      'permission:grant',
      'audit:read',
      'checkin:manage',
      'task:manage',
      'stats:export',
    ].forEach((c) => capabilities.add(c));

    [
      'admin-overview',
      'org-course',
      'roster',
      'checkin',
      'training',
      'homework',
      'export',
      'audit',
    ].forEach(addMenu);
  } else if (user.baseRole === 'teacher') {
    // 严格保持 svc-agent 仅限 baseRole === 'teacher'
    [
      'agent:workbench',
      'org:manage',
      'course:manage',
      'roster:manage',
      'permission:grant',
      'checkin:manage',
      'task:manage',
      'stats:export',
    ].forEach((c) => capabilities.add(c));

    ['workbench', 'org-course', 'roster', 'checkin', 'training', 'homework', 'export'].forEach(
      addMenu
    );
  } else {
    // student
    capabilities.add('student:workspace');
    addMenu('student-home');

    if (
      grantedPerms.has(PERMISSION_CODES.ORG_CREATE) ||
      grantedPerms.has(PERMISSION_CODES.ORG_UPDATE) ||
      grantedPerms.has(PERMISSION_CODES.ORG_MEMBER_MANAGE)
    ) {
      capabilities.add('org:manage');
      addMenu('org-course');
    }

    if (
      grantedPerms.has(PERMISSION_CODES.COURSE_CREATE) ||
      grantedPerms.has(PERMISSION_CODES.COURSE_UPDATE) ||
      grantedPerms.has(PERMISSION_CODES.COURSE_ARCHIVE)
    ) {
      capabilities.add('course:manage');
      addMenu('org-course');
    }

    if (
      grantedPerms.has(PERMISSION_CODES.ORG_PERMISSION_GRANT) ||
      grantedPerms.has(PERMISSION_CODES.COURSE_PERMISSION_GRANT)
    ) {
      capabilities.add('permission:grant');
      addMenu('org-course');
    }

    if (
      grantedPerms.has(PERMISSION_CODES.CHECKIN_SESSION_CREATE) ||
      grantedPerms.has(PERMISSION_CODES.CHECKIN_SESSION_READ) ||
      grantedPerms.has(PERMISSION_CODES.CHECKIN_LEAVE_REVIEW) ||
      grantedPerms.has(PERMISSION_CODES.CHECKIN_RECORD_CORRECT)
    ) {
      capabilities.add('checkin:manage');
      addMenu('checkin');
    }

    if (
      grantedPerms.has(PERMISSION_CODES.TASK_CREATE) ||
      grantedPerms.has(PERMISSION_CODES.TASK_GRADE) ||
      grantedPerms.has(PERMISSION_CODES.TASK_RETURN)
    ) {
      capabilities.add('task:manage');
      addMenu('training');
      addMenu('homework');
    }

    if (grantedPerms.has(PERMISSION_CODES.STATS_EXPORT)) {
      capabilities.add('stats:export');
      addMenu('export');
    }

    if (
      grantedPerms.has(PERMISSION_CODES.PLATFORM_ORG_REQUEST_REVIEW) ||
      grantedPerms.has(PERMISSION_CODES.PLATFORM_DEVICE_REVIEW) ||
      grantedPerms.has(PERMISSION_CODES.PLATFORM_USER_UNBIND) ||
      grantedPerms.has(PERMISSION_CODES.PLATFORM_ADMIN_MANAGE)
    ) {
      capabilities.add('platform:admin');
      addMenu('admin-overview');
    }
  }

  return {
    user: safeUser,
    scopedGrants,
    capabilities: [...capabilities],
    navMenus,
  };
}
