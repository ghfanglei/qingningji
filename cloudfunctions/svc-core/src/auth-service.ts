import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  computeSessionProfile,
  PERMISSION_CODES,
  PermissionDeniedError,
  requirePermission,
  writeAuditLog,
  type AuditLog,
  type BaseRole,
  type Course,
  type Organization,
  type PermissionGrant,
  type SafeUser,
  type SessionProfile,
  type User,
  type UserStatus,
} from '@qingning/shared';
import type { CoreDatabase } from './db';
import { deriveInitialStudentPassword, hashPassword, verifyPassword } from './password';
import { loadPermissionContext, requireActiveUser } from './permission-context';
import { signSessionToken } from './session-token';

export interface WechatAuthContext {
  miniProgramOpenId?: string;
  unionId?: string;
  FROM_OPENID?: string;
  OPENID?: string;
  FROM_UNIONID?: string;
  UNIONID?: string;
}

export interface PasswordLoginOptions {
  sessionSecret?: string;
  initAdminAccount?: string;
  initAdminPassword?: string;
  now?: () => number;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function normalizeWechatContext(wxContext: WechatAuthContext = {}): {
  openId: string;
  unionId: string;
} {
  const openId = (
    wxContext.miniProgramOpenId ||
    wxContext.FROM_OPENID ||
    wxContext.OPENID ||
    ''
  ).trim();
  const unionId = (
    wxContext.unionId ||
    wxContext.FROM_UNIONID ||
    wxContext.UNIONID ||
    ''
  ).trim();
  return { openId, unionId };
}

async function findUserByAccountNo(db: CoreDatabase, accountNo: string): Promise<User | null> {
  const byAccount = await db.collection('users').where({ accountNo }).limit(1).get();
  if (byAccount.data.length > 0) {
    return byAccount.data[0] as User;
  }
  const byStudentNo = await db.collection('users').where({ studentNo: accountNo }).limit(1).get();
  if (byStudentNo.data.length > 0) {
    return byStudentNo.data[0] as User;
  }
  return null;
}

async function findBoundWechatUsers(
  db: CoreDatabase,
  openId: string,
  unionId: string
): Promise<User[]> {
  const seen = new Map<string, User>();
  const addMatches = (rows: unknown[]) => {
    for (const raw of rows) {
      const u = raw as User;
      if (u && u.id) {
        seen.set(u.id, u);
      }
    }
  };

  if (unionId) {
    const [r1, r2] = await Promise.all([
      db.collection('users').where({ wechatUnionId: unionId }).limit(5).get(),
      db.collection('users').where({ unionId }).limit(5).get(),
    ]);
    addMatches(r1.data);
    addMatches(r2.data);
  }

  if (openId) {
    const [r1, r2] = await Promise.all([
      db.collection('users').where({ wechatOpenId: openId }).limit(5).get(),
      db.collection('users').where({ miniProgramOpenId: openId }).limit(5).get(),
    ]);
    addMatches(r1.data);
    addMatches(r2.data);
  }

  return [...seen.values()];
}

function isBoundAccountUser(user: User): boolean {
  return Boolean(
    user.accountNo?.trim() ||
      user.studentNo?.trim() ||
      user.baseRole === 'system_admin' ||
      user.baseRole === 'teacher'
  );
}

/**
 * 构建带作用域名称的 SessionProfile（剥离密码哈希与盐）。
 */
export async function buildSessionProfile(
  db: CoreDatabase,
  user: User,
  now = Date.now()
): Promise<SessionProfile> {
  const grantRes = await db
    .collection('permissionGrants')
    .where({ userId: user.id })
    .limit(200)
    .get();
  const grants = grantRes.data as PermissionGrant[];

  const activeGrants = grants.filter(
    (g) => g.revokedAt == null && (g.expiresAt == null || g.expiresAt > now)
  );

  const scopeNames: Record<string, string> = {
    'platform:platform': '全平台',
    platform: '全平台',
  };

  const orgIds = new Set(
    activeGrants.filter((g) => g.scopeType === 'organization').map((g) => g.scopeId)
  );
  const courseIds = new Set(
    activeGrants.filter((g) => g.scopeType === 'course').map((g) => g.scopeId)
  );

  if (orgIds.size > 0) {
    const orgsRes = await db.collection('organizations').where({}).limit(1000).get();
    for (const org of orgsRes.data as Organization[]) {
      if (orgIds.has(org.id)) {
        scopeNames[`organization:${org.id}`] = org.name;
      }
    }
  }
  if (courseIds.size > 0) {
    const coursesRes = await db.collection('courses').where({}).limit(1000).get();
    for (const course of coursesRes.data as Course[]) {
      if (courseIds.has(course.id)) {
        scopeNames[`course:${course.id}`] = course.name;
      }
    }
  }

  return computeSessionProfile(user, grants, { now, scopeNames });
}

/**
 * 账号密码登录：支持冷启动幂等引导首位 system_admin，签发 HMAC Token 与 SessionProfile。
 */
export async function loginByPassword(
  db: CoreDatabase,
  input: { accountNo: string; password: string },
  options: PasswordLoginOptions = {}
): Promise<{
  token: string;
  expiresAt: number;
  mustChangePassword: boolean;
  sessionProfile: SessionProfile;
}> {
  const accountNo = assertNonEmptyString(input.accountNo, 'accountNo');
  const password = assertNonEmptyString(input.password, 'password');
  const nowFn = options.now ?? Date.now;
  const ts = nowFn();

  let user = await findUserByAccountNo(db, accountNo);

  // 环境变量冷启动（Bootstrap）：仅当库中不存在任何 system_admin 且匹配环境变量时创建首位管理员
  if (!user) {
    const existingAdmins = await db
      .collection('users')
      .where({ baseRole: 'system_admin' })
      .limit(1)
      .get();

    const envAccount = (options.initAdminAccount ?? process.env.INIT_ADMIN_ACCOUNT ?? '').trim();
    const envPassword = options.initAdminPassword ?? process.env.INIT_ADMIN_PASSWORD ?? '';

    if (
      existingAdmins.data.length === 0 &&
      envAccount &&
      envPassword &&
      accountNo === envAccount &&
      password === envPassword
    ) {
      const { passwordHash, passwordSalt } = hashPassword(password);
      const adminId = newId('usr');
      const bootstrapAdmin: User = {
        id: adminId,
        accountNo,
        name: '系统管理员',
        baseRole: 'system_admin',
        status: 'active',
        passwordHash,
        passwordSalt,
        mustChangePassword: true,
        lastLoginAt: ts,
        createdAt: ts,
        updatedAt: ts,
      };
      await db
        .collection('users')
        .doc(adminId)
        .set({ data: bootstrapAdmin as unknown as Record<string, unknown> });

      await writeAuditLog(db, {
        actorId: adminId,
        action: 'auth.bootstrap_admin',
        scopeType: 'platform',
        scopeId: 'platform',
        targetId: adminId,
        after: { accountNo, baseRole: 'system_admin' },
        createdAt: ts,
      });

      user = bootstrapAdmin;
    }
  }

  if (!user) {
    throw new PermissionDeniedError('账号或密码错误', 401, 'INVALID_CREDENTIALS');
  }
  if (user.status !== 'active') {
    throw new PermissionDeniedError('当前账号已被禁用', 403, 'USER_DISABLED');
  }

  if (!verifyPassword(password, user.passwordHash, user.passwordSalt)) {
    throw new PermissionDeniedError('账号或密码错误', 401, 'INVALID_CREDENTIALS');
  }

  const updatedFields: Partial<User> = {
    lastLoginAt: ts,
    updatedAt: ts,
    ...(user.accountNo ? {} : { accountNo }),
  };
  await db.collection('users').doc(user.id).update({ data: updatedFields });

  const updatedUser: User = { ...user, ...updatedFields };
  const { token, expiresAt } = signSessionToken(updatedUser.id, {
    secret: options.sessionSecret,
    now: ts,
  });
  const sessionProfile = await buildSessionProfile(db, updatedUser, ts);

  return {
    token,
    expiresAt,
    mustChangePassword: Boolean(updatedUser.mustChangePassword),
    sessionProfile,
  };
}

/**
 * 小程序微信静默登录：兼容共享环境 FROM_OPENID || OPENID 与 FROM_UNIONID || UNIONID。
 * 已绑定返回 { bound: true, sessionProfile }，未绑定返回 { bound: false }。
 */
export async function loginByWechat(
  db: CoreDatabase,
  wxContext: WechatAuthContext,
  now: () => number = Date.now
): Promise<
  | { bound: true; sessionProfile: SessionProfile }
  | { bound: false }
> {
  const { openId, unionId } = normalizeWechatContext(wxContext);
  if (!openId && !unionId) {
    throw new Error('Missing WeChat identity context (OPENID or UNIONID).');
  }

  const matches = await findBoundWechatUsers(db, openId, unionId);
  const boundUser = matches.find(isBoundAccountUser);
  if (!boundUser) {
    return { bound: false };
  }

  if (boundUser.status !== 'active') {
    throw new PermissionDeniedError('当前账号已被禁用', 403, 'USER_DISABLED');
  }

  const ts = now();
  const patch: Partial<User> = {
    lastLoginAt: ts,
    updatedAt: ts,
    ...(openId ? { wechatOpenId: openId, miniProgramOpenId: openId } : {}),
    ...(unionId ? { wechatUnionId: unionId, unionId, unionIdPending: false } : {}),
  };
  await db.collection('users').doc(boundUser.id).update({ data: patch });

  const updatedUser: User = { ...boundUser, ...patch };
  const sessionProfile = await buildSessionProfile(db, updatedUser, ts);

  return {
    bound: true,
    sessionProfile,
  };
}

/**
 * 小程序账号密码校验后绑定当前微信（严禁覆盖已绑定他人的账号或微信）。
 */
export async function bindWechat(
  db: CoreDatabase,
  input: { accountNo: string; password: string },
  wxContext: WechatAuthContext,
  now: () => number = Date.now
): Promise<{
  bound: true;
  mustChangePassword: boolean;
  sessionProfile: SessionProfile;
}> {
  const accountNo = assertNonEmptyString(input.accountNo, 'accountNo');
  const password = assertNonEmptyString(input.password, 'password');
  const { openId, unionId } = normalizeWechatContext(wxContext);

  if (!openId && !unionId) {
    throw new Error('Missing WeChat identity context (OPENID or UNIONID).');
  }

  const targetUser = await findUserByAccountNo(db, accountNo);
  if (!targetUser) {
    throw new PermissionDeniedError('账号或密码错误', 401, 'INVALID_CREDENTIALS');
  }
  if (targetUser.status !== 'active') {
    throw new PermissionDeniedError('当前账号已被禁用', 403, 'USER_DISABLED');
  }
  if (!verifyPassword(password, targetUser.passwordHash, targetUser.passwordSalt)) {
    throw new PermissionDeniedError('账号或密码错误', 401, 'INVALID_CREDENTIALS');
  }

  const existingOpenId = (targetUser.wechatOpenId ?? targetUser.miniProgramOpenId ?? '').trim();
  const existingUnionId = (targetUser.wechatUnionId ?? targetUser.unionId ?? '').trim();

  if (
    (existingOpenId && openId && existingOpenId !== openId) ||
    (existingUnionId && unionId && existingUnionId !== unionId)
  ) {
    throw new PermissionDeniedError(
      '该账号已绑定其他微信，请联系管理员解绑后再试',
      403,
      'ACCOUNT_WECHAT_CONFLICT'
    );
  }

  const wechatUsers = await findBoundWechatUsers(db, openId, unionId);
  const conflictingOther = wechatUsers.find(
    (u) => u.id !== targetUser.id && isBoundAccountUser(u)
  );
  if (conflictingOther) {
    throw new PermissionDeniedError(
      '当前微信已绑定其他账号，请先解绑后再试',
      403,
      'WECHAT_ALREADY_BOUND'
    );
  }

  const ts = now();
  const patch: Partial<User> = {
    accountNo: targetUser.accountNo || accountNo,
    ...(openId ? { wechatOpenId: openId, miniProgramOpenId: openId } : {}),
    ...(unionId
      ? { wechatUnionId: unionId, unionId, unionIdPending: false }
      : { unionIdPending: !existingUnionId }),
    lastLoginAt: ts,
    updatedAt: ts,
  };

  await db.collection('users').doc(targetUser.id).update({ data: patch });
  const updatedUser: User = { ...targetUser, ...patch };

  await writeAuditLog(db, {
    actorId: updatedUser.id,
    action: 'auth.bindWechat',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: updatedUser.id,
    after: {
      accountNo: updatedUser.accountNo,
      hasOpenId: Boolean(openId),
      hasUnionId: Boolean(unionId),
    },
    createdAt: ts,
  });

  const sessionProfile = await buildSessionProfile(db, updatedUser, ts);
  return {
    bound: true,
    mustChangePassword: Boolean(updatedUser.mustChangePassword),
    sessionProfile,
  };
}

/**
 * 解绑微信：支持本人解绑与管理员强制解绑（写审计日志）。
 */
export async function unbindWechat(
  db: CoreDatabase,
  actorId: string,
  input: { targetUserId?: string; reason?: string } = {},
  now: () => number = Date.now
): Promise<{ unbound: true; userId: string }> {
  const actor = await requireActiveUser(db, actorId);
  const targetUserId = input.targetUserId?.trim() || actor.id;
  const ts = now();

  if (targetUserId !== actor.id) {
    const ctx = await loadPermissionContext(db, actor.id, { now: ts });
    requirePermission(ctx, {
      permission: PERMISSION_CODES.PLATFORM_USER_UNBIND,
      scopeType: 'platform',
      scopeId: 'platform',
      isWrite: true,
    });
  }

  const targetRes = await db.collection('users').doc(targetUserId).get();
  const target = targetRes.data as User | undefined;
  if (!target) {
    throw new Error(`User ${targetUserId} not found`);
  }

  await db.collection('users').doc(targetUserId).update({
    data: {
      wechatOpenId: null,
      wechatUnionId: null,
      miniProgramOpenId: '',
      unionId: '',
      unionIdPending: false,
      updatedAt: ts,
    },
  });

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'auth.unbindWechat',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: targetUserId,
    before: {
      wechatOpenId: target.wechatOpenId ?? target.miniProgramOpenId ?? null,
      wechatUnionId: target.wechatUnionId ?? target.unionId ?? null,
    },
    after: {
      wechatOpenId: null,
      wechatUnionId: null,
    },
    reason: input.reason?.trim() || (targetUserId === actor.id ? '本人解绑微信' : '管理员强制解绑'),
    createdAt: ts,
  });

  return { unbound: true, userId: targetUserId };
}

/**
 * 修改密码：首次强制改密可免传旧密码或校验旧密码，常规改密需校验旧密码；完成后清除 mustChangePassword。
 */
export async function changePassword(
  db: CoreDatabase,
  actorId: string,
  input: { oldPassword?: string; newPassword: string },
  now: () => number = Date.now
): Promise<{ changed: true; sessionProfile: SessionProfile }> {
  const user = await requireActiveUser(db, actorId);
  const newPassword = assertNonEmptyString(input.newPassword, 'newPassword');
  if (newPassword.length < 6) {
    throw new Error('新密码长度至少为 6 位');
  }

  if (!user.mustChangePassword || input.oldPassword !== undefined) {
    const oldPassword = assertNonEmptyString(input.oldPassword ?? '', 'oldPassword');
    if (!verifyPassword(oldPassword, user.passwordHash, user.passwordSalt)) {
      throw new PermissionDeniedError('原密码错误', 403, 'INVALID_OLD_PASSWORD');
    }
  }

  const ts = now();
  const { passwordHash, passwordSalt } = hashPassword(newPassword);
  const patch: Partial<User> = {
    passwordHash,
    passwordSalt,
    mustChangePassword: false,
    updatedAt: ts,
  };
  await db.collection('users').doc(user.id).update({ data: patch });

  await writeAuditLog(db, {
    actorId: user.id,
    action: 'auth.changePassword',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: user.id,
    createdAt: ts,
  });

  const updatedUser: User = { ...user, ...patch };
  const sessionProfile = await buildSessionProfile(db, updatedUser, ts);
  return { changed: true, sessionProfile };
}

/**
 * 管理员重置用户密码（置 mustChangePassword: true，写审计日志）。
 */
export async function adminResetPassword(
  db: CoreDatabase,
  actorId: string,
  input: { targetUserId: string; newPassword?: string; reason?: string },
  now: () => number = Date.now
): Promise<{ reset: true; userId: string; mustChangePassword: true }> {
  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, { now: ts });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.PLATFORM_ADMIN_MANAGE,
    scopeType: 'platform',
    scopeId: 'platform',
    isWrite: true,
  });

  const targetUserId = assertNonEmptyString(input.targetUserId, 'targetUserId');
  const targetRes = await db.collection('users').doc(targetUserId).get();
  const target = targetRes.data as User | undefined;
  if (!target) {
    throw new Error(`User ${targetUserId} not found`);
  }

  const nextPassword =
    input.newPassword?.trim() ||
    (target.studentNo ? deriveInitialStudentPassword(target.studentNo) : '');
  if (!nextPassword) {
    throw new Error('请指定新密码');
  }

  const { passwordHash, passwordSalt } = hashPassword(nextPassword);
  await db.collection('users').doc(targetUserId).update({
    data: {
      passwordHash,
      passwordSalt,
      mustChangePassword: true,
      updatedAt: ts,
    },
  });

  await writeAuditLog(db, {
    actorId,
    action: 'admin.resetPassword',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: targetUserId,
    reason: input.reason?.trim() || '管理员重置密码',
    createdAt: ts,
  });

  return { reset: true, userId: targetUserId, mustChangePassword: true };
}

export async function getSessionProfile(
  db: CoreDatabase,
  actorId: string,
  now: () => number = Date.now
): Promise<SessionProfile> {
  const user = await requireActiveUser(db, actorId);
  return buildSessionProfile(db, user, now());
}

export async function listAdminUsers(
  db: CoreDatabase,
  actorId: string
): Promise<SafeUser[]> {
  const ctx = await loadPermissionContext(db, actorId);
  requirePermission(ctx, {
    permission: PERMISSION_CODES.PLATFORM_ADMIN_MANAGE,
    scopeType: 'platform',
    scopeId: 'platform',
    isWrite: false,
  });

  const res = await db.collection('users').where({}).limit(1000).get();
  return (res.data as User[])
    .map(({ passwordHash: _ph, passwordSalt: _ps, ...safe }) => safe)
    .sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function listAuditLogs(
  db: CoreDatabase,
  actorId: string,
  limit = 100
): Promise<AuditLog[]> {
  const ctx = await loadPermissionContext(db, actorId);
  requirePermission(ctx, {
    permission: PERMISSION_CODES.PLATFORM_ADMIN_MANAGE,
    scopeType: 'platform',
    scopeId: 'platform',
    isWrite: false,
  });

  const res = await db.collection('auditLogs').where({}).limit(Math.min(limit, 200)).get();
  return (res.data as AuditLog[]).sort((a, b) => b.createdAt - a.createdAt);
}

const VALID_BASE_ROLES: ReadonlySet<BaseRole> = new Set([
  'student',
  'teacher',
  'system_admin',
]);

function toSafeUser(user: User): SafeUser {
  const { passwordHash: _ph, passwordSalt: _ps, ...safe } = user;
  return safe;
}

/**
 * 管理员创建账号（教师 / 管理员 / 学生）：严格校验 system_admin、accountNo 唯一，
 * 未传初始密码默认取账号后 6 位（不足 6 位取完整账号），标记 mustChangePassword = true，并写审计日志。
 */
export async function adminCreateUser(
  db: CoreDatabase,
  actorId: string,
  input: {
    accountNo: string;
    name: string;
    baseRole: BaseRole;
    initialPassword?: string;
  },
  now: () => number = Date.now
): Promise<SafeUser> {
  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, { now: ts });
  if (!ctx.user || ctx.user.baseRole !== 'system_admin') {
    throw new PermissionDeniedError('仅系统管理员可执行创建账号操作', 403, 'ADMIN_ONLY');
  }
  const actor = ctx.user;
  requirePermission(ctx, {
    permission: PERMISSION_CODES.PLATFORM_ADMIN_MANAGE,
    scopeType: 'platform',
    scopeId: 'platform',
    isWrite: true,
  });

  const accountNo = assertNonEmptyString(input.accountNo, 'accountNo');
  const name = assertNonEmptyString(input.name, 'name');
  if (!VALID_BASE_ROLES.has(input.baseRole)) {
    throw new Error('baseRole 必须为 student、teacher 或 system_admin');
  }

  const existing = await findUserByAccountNo(db, accountNo);
  if (existing) {
    throw new PermissionDeniedError(
      `账号 ${accountNo} 已存在，请勿重复创建`,
      403,
      'ACCOUNT_ALREADY_EXISTS'
    );
  }

  const rawPassword =
    input.initialPassword !== undefined && input.initialPassword.trim().length > 0
      ? input.initialPassword.trim()
      : deriveInitialStudentPassword(accountNo);

  const { passwordHash, passwordSalt } = hashPassword(rawPassword);
  const userId = newId('usr');
  const newUser: User = {
    id: userId,
    accountNo,
    ...(input.baseRole === 'student' ? { studentNo: accountNo } : {}),
    name,
    baseRole: input.baseRole,
    status: 'active',
    passwordHash,
    passwordSalt,
    mustChangePassword: true,
    createdAt: ts,
    updatedAt: ts,
  };

  await db
    .collection('users')
    .doc(userId)
    .set({ data: newUser as unknown as Record<string, unknown> });

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'admin.users.create',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: userId,
    after: {
      accountNo,
      name,
      baseRole: input.baseRole,
      status: 'active',
      mustChangePassword: true,
    },
    createdAt: ts,
  });

  return toSafeUser(newUser);
}

/**
 * 管理员启用/禁用账号（active / disabled）：
 * 严格校验 system_admin，禁止禁用自己或最后一个活跃管理员，并写审计日志。
 */
export async function adminUpdateUserStatus(
  db: CoreDatabase,
  actorId: string,
  input: {
    targetUserId: string;
    status: UserStatus;
    reason?: string;
  },
  now: () => number = Date.now
): Promise<SafeUser> {
  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, { now: ts });
  if (!ctx.user || ctx.user.baseRole !== 'system_admin') {
    throw new PermissionDeniedError('仅系统管理员可执行账号启停操作', 403, 'ADMIN_ONLY');
  }
  const actor = ctx.user;
  requirePermission(ctx, {
    permission: PERMISSION_CODES.PLATFORM_ADMIN_MANAGE,
    scopeType: 'platform',
    scopeId: 'platform',
    isWrite: true,
  });

  const targetUserId = assertNonEmptyString(input.targetUserId, 'targetUserId');
  if (input.status !== 'active' && input.status !== 'disabled') {
    throw new Error('status 必须为 active 或 disabled');
  }

  const targetRes = await db.collection('users').doc(targetUserId).get();
  const target = targetRes.data as User | undefined;
  if (!target) {
    throw new Error(`User ${targetUserId} not found`);
  }

  if (input.status === 'disabled') {
    if (target.id === actor.id) {
      throw new PermissionDeniedError('不能禁用当前登录账号', 403, 'CANNOT_DISABLE_SELF');
    }

    if (target.baseRole === 'system_admin' && target.status === 'active') {
      const adminsRes = await db
        .collection('users')
        .where({ baseRole: 'system_admin', status: 'active' })
        .limit(100)
        .get();
      const otherActiveAdmins = (adminsRes.data as User[]).filter(
        (u) => u.id !== target.id && u.status === 'active'
      );
      if (otherActiveAdmins.length === 0) {
        throw new PermissionDeniedError(
          '不能禁用最后一个活跃的系统管理员',
          403,
          'CANNOT_DISABLE_LAST_ADMIN'
        );
      }
    }
  }

  const beforeStatus = target.status;
  await db.collection('users').doc(targetUserId).update({
    data: {
      status: input.status,
      updatedAt: ts,
    },
  });

  const updatedUser: User = {
    ...target,
    status: input.status,
    updatedAt: ts,
  };

  await writeAuditLog(db, {
    actorId: actor.id,
    action: 'admin.users.updateStatus',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: targetUserId,
    before: { status: beforeStatus },
    after: { status: input.status },
    reason: input.reason?.trim() || (input.status === 'disabled' ? '管理员禁用账号' : '管理员启用账号'),
    createdAt: ts,
  });

  return toSafeUser(updatedUser);
}
