import { describe, expect, it } from 'vitest';
import {
  INTERNAL_AUTH_TTL_MS,
  PermissionDeniedError,
  signInternalAuth,
  type User,
} from '@qingning/shared';
import { adminCreateUser, adminUpdateUserStatus, loginByPassword } from '../auth-service';
import type { CoreDatabase } from '../db';
import { createSvcCoreHandler } from '../index';

function createInMemoryCoreDb(): {
  db: CoreDatabase & { createCollection: (name: string) => Promise<void> };
  tables: Map<string, Map<string, Record<string, unknown>>>;
  createdCollections: string[];
} {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  const createdCollections: string[] = [];

  const getTable = (name: string) => {
    let table = tables.get(name);
    if (!table) {
      table = new Map();
      tables.set(name, table);
    }
    return table;
  };

  const db: CoreDatabase & { createCollection: (name: string) => Promise<void> } = {
    async createCollection(name: string) {
      createdCollections.push(name);
      getTable(name);
    },
    collection(name: string) {
      const table = getTable(name);
      return {
        doc(id: string) {
          return {
            async get() {
              const row = table.get(id);
              return { data: row ? { ...row } : undefined };
            },
            async set({ data }) {
              table.set(id, { ...data });
            },
            async update({ data }) {
              const prev = table.get(id);
              if (!prev) throw new Error(`Document ${name}/${id} not found`);
              table.set(id, { ...prev, ...data });
            },
          };
        },
        async add({ data }) {
          const id = String(data.id ?? `doc_${table.size + 1}`);
          table.set(id, { ...data, id });
          return { id };
        },
        where(query: Record<string, unknown>) {
          let limitCount = Infinity;
          const ref = {
            limit(n: number) {
              limitCount = n;
              return ref;
            },
            async get() {
              const matched: Record<string, unknown>[] = [];
              for (const row of table.values()) {
                const isMatch = Object.entries(query).every(([k, v]) => row[k] === v);
                if (isMatch) {
                  matched.push({ ...row });
                  if (matched.length >= limitCount) break;
                }
              }
              return { data: matched };
            },
          };
          return ref;
        },
      };
    },
    async runTransaction<T>(work: (tx: CoreDatabase) => Promise<T>): Promise<T> {
      return work(db);
    },
  };

  return { db, tables, createdCollections };
}

async function seedActors(db: CoreDatabase) {
  const admin: User = {
    id: 'usr_admin_1',
    accountNo: 'admin01',
    name: '主管理员',
    baseRole: 'system_admin',
    status: 'active',
    wechatOpenId: 'wx_admin_1',
    createdAt: 1000,
    updatedAt: 1000,
  };
  const student: User = {
    id: 'usr_stu_1',
    accountNo: '20260001',
    studentNo: '20260001',
    name: '张三',
    baseRole: 'student',
    status: 'active',
    wechatOpenId: 'wx_stu_1',
    createdAt: 1000,
    updatedAt: 1000,
  };
  await db.collection('users').doc(admin.id).set({ data: admin as unknown as Record<string, unknown> });
  await db.collection('users').doc(student.id).set({ data: student as unknown as Record<string, unknown> });
}

describe('svc-core 安全加固与管理员账号闭环', () => {
  const SECRET = 'vitest-svc-core-internal-secret';

  it('伪造 event.userId 与伪造 event.wxContext 均被拦截', async () => {
    const { db } = createInMemoryCoreDb();
    await seedActors(db);
    const handler = createSvcCoreHandler(db);

    // 1. 小程序直调场景：真实 wxContext 是学生，试图通过 event.userId 冒充管理员调用 admin.users.list -> 被拒
    await expect(
      handler(
        {
          action: 'admin.users.list',
          userId: 'usr_admin_1',
          wxContext: { miniProgramOpenId: 'wx_admin_1' },
        },
        { wxContext: { FROM_OPENID: 'wx_stu_1' }, internalAuthSecret: SECRET }
      )
    ).rejects.toThrowError(PermissionDeniedError);

    // 2. 公开接口 auth.loginByWechat：客户端伪造 event.wxContext 冒充管理员，但服务端真实 wxContext 未绑定 -> 必须返回 bound: false
    const spoofedLogin = (await handler(
      {
        action: 'auth.loginByWechat',
        wxContext: { miniProgramOpenId: 'wx_admin_1' },
      },
      { wxContext: { OPENID: 'wx_unbound_attacker' }, internalAuthSecret: SECRET }
    )) as { ok: boolean; data: { bound: boolean } };
    expect(spoofedLogin.data.bound).toBe(false);

    // 3. 无 _internalAuth 且无真实服务端 wxContext，即使伪造 event.userId 也直接 401 拒绝
    await expect(
      handler({
        action: 'auth.getSessionProfile',
        userId: 'usr_admin_1',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 4. 过期 _internalAuth 被拒绝
    const now = 1_750_000_000_000;
    const expiredAuth = signInternalAuth('admin.users.list', 'usr_admin_1', {
      secret: SECRET,
      now: now - INTERNAL_AUTH_TTL_MS - 5000,
    });
    await expect(
      handler(
        {
          action: 'admin.users.list',
          _internalAuth: expiredAuth,
        },
        { internalAuthSecret: SECRET, now: () => now }
      )
    ).rejects.toThrowError(PermissionDeniedError);
  });

  it('initCollections 仅允许 system_admin 或有效 _internalAuth 执行', async () => {
    const { db } = createInMemoryCoreDb();
    await seedActors(db);
    const handler = createSvcCoreHandler(db);

    // 学生通过真实 wxContext 调用 initCollections 被拒
    await expect(
      handler(
        { action: 'initCollections', userId: 'usr_admin_1' },
        { wxContext: { FROM_OPENID: 'wx_stu_1' }, internalAuthSecret: SECRET }
      )
    ).rejects.toThrowError(PermissionDeniedError);

    // system_admin 通过真实 wxContext 调用成功
    const byAdmin = (await handler(
      { action: 'initCollections' },
      { wxContext: { FROM_OPENID: 'wx_admin_1' }, internalAuthSecret: SECRET }
    )) as { ok: boolean };
    expect(byAdmin.ok).toBe(true);

    // 有效 _internalAuth 调用成功
    const byInternal = (await handler(
      {
        action: 'initCollections',
        _internalAuth: signInternalAuth('initCollections', '', { secret: SECRET }),
      },
      { internalAuthSecret: SECRET }
    )) as { ok: boolean };
    expect(byInternal.ok).toBe(true);
  });

  it('admin.users.create 校验唯一性、默认密码取后 6 位并标记 mustChangePassword=true', async () => {
    const { db, tables } = createInMemoryCoreDb();
    await seedActors(db);
    const handler = createSvcCoreHandler(db);

    // 非管理员不可创建
    await expect(
      adminCreateUser(db, 'usr_stu_1', {
        accountNo: 'T2026001',
        name: '李老师',
        baseRole: 'teacher',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 管理员通过路由创建教师（未传初始密码 -> 默认取账号后 6 位 "260001"）
    const createdTeacherRes = (await handler(
      {
        action: 'admin.users.create',
        _internalAuth: signInternalAuth('admin.users.create', 'usr_admin_1', { secret: SECRET }),
        payload: {
          accountNo: 'T260001',
          name: '李老师',
          baseRole: 'teacher',
        },
      },
      { internalAuthSecret: SECRET }
    )) as { ok: boolean; data: { id: string; mustChangePassword?: boolean; passwordHash?: string } };
    expect(createdTeacherRes.ok).toBe(true);
    expect(createdTeacherRes.data.mustChangePassword).toBe(true);
    expect(createdTeacherRes.data.passwordHash).toBeUndefined();

    // 验证默认密码（账号后 6 位 "260001"）可正常登录
    const loginRes = await loginByPassword(
      db,
      { accountNo: 'T260001', password: '260001' },
      { sessionSecret: 'vitest-session-secret' }
    );
    expect(loginRes.mustChangePassword).toBe(true);

    // 账号不足 6 位时取完整账号作为初始密码
    await adminCreateUser(db, 'usr_admin_1', {
      accountNo: 'T009',
      name: '短号教师',
      baseRole: 'teacher',
    });
    const shortLogin = await loginByPassword(
      db,
      { accountNo: 'T009', password: 'T009' },
      { sessionSecret: 'vitest-session-secret' }
    );
    expect(shortLogin.sessionProfile.user.accountNo).toBe('T009');

    // 重复 accountNo 被拦截
    await expect(
      adminCreateUser(db, 'usr_admin_1', {
        accountNo: 'T260001',
        name: '重复教师',
        baseRole: 'teacher',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 审计日志已记录
    const logs = [...(tables.get('auditLogs')?.values() ?? [])];
    expect(logs.some((l) => l.action === 'admin.users.create')).toBe(true);
  });

  it('admin.users.updateStatus 禁止禁用自己和最后一个活跃管理员，支持正常启停', async () => {
    const { db, tables } = createInMemoryCoreDb();
    await seedActors(db);

    // 禁止禁用自己
    await expect(
      adminUpdateUserStatus(db, 'usr_admin_1', {
        targetUserId: 'usr_admin_1',
        status: 'disabled',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 正常禁用普通学生，再重新启用
    const disabledStu = await adminUpdateUserStatus(db, 'usr_admin_1', {
      targetUserId: 'usr_stu_1',
      status: 'disabled',
      reason: '休学暂停',
    });
    expect(disabledStu.status).toBe('disabled');

    const activeStu = await adminUpdateUserStatus(db, 'usr_admin_1', {
      targetUserId: 'usr_stu_1',
      status: 'active',
    });
    expect(activeStu.status).toBe('active');

    // 新增第二个管理员后，可以禁用对方，但不能禁用最后一个活跃管理员
    const admin2 = await adminCreateUser(db, 'usr_admin_1', {
      accountNo: 'admin02',
      name: '副管理员',
      baseRole: 'system_admin',
      initialPassword: 'Admin2Pass!',
    });

    const disabledAdmin2 = await adminUpdateUserStatus(db, 'usr_admin_1', {
      targetUserId: admin2.id,
      status: 'disabled',
    });
    expect(disabledAdmin2.status).toBe('disabled');

    // 此时仅剩 usr_admin_1 为活跃管理员，把 admin2 先改为普通情况外：若 admin2 重新启用再禁用 admin1，再尝试禁用 admin2（最后一个活跃管理员）应被拒绝
    await adminUpdateUserStatus(db, 'usr_admin_1', {
      targetUserId: admin2.id,
      status: 'active',
    });
    await adminUpdateUserStatus(db, admin2.id, {
      targetUserId: 'usr_admin_1',
      status: 'disabled',
    });
    // 此时 admin2 是最后一个活跃管理员：既不能禁用自己，即便通过其他 system_admin 账户（如已停用）也无法禁用；
    // 额外测试：如果库中仅有一个活跃管理员且非自己（模拟边界场景）
    const fakeCaller: User = {
      id: 'usr_admin_disabled_edge',
      accountNo: 'admin_edge',
      name: '边缘测试',
      baseRole: 'system_admin',
      status: 'active',
      createdAt: 1000,
      updatedAt: 1000,
    };
    await db
      .collection('users')
      .doc(fakeCaller.id)
      .set({ data: fakeCaller as unknown as Record<string, unknown> });
    // 现在活跃管理员是 admin2 和 fakeCaller，禁用 admin2 成功
    await adminUpdateUserStatus(db, fakeCaller.id, {
      targetUserId: admin2.id,
      status: 'disabled',
    });
    // 现在只剩 fakeCaller，禁止禁用自己（同时也是最后一个活跃管理员）
    await expect(
      adminUpdateUserStatus(db, fakeCaller.id, {
        targetUserId: fakeCaller.id,
        status: 'disabled',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    const logs = [...(tables.get('auditLogs')?.values() ?? [])];
    expect(logs.some((l) => l.action === 'admin.users.updateStatus')).toBe(true);
  });
});
