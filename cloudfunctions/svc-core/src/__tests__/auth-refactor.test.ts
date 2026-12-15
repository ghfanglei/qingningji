import { describe, expect, it } from 'vitest';
import type { User } from '@qingning/shared';
import {
  adminResetPassword,
  bindWechat,
  changePassword,
  loginByPassword,
  loginByWechat,
  unbindWechat,
} from '../auth-service';
import type { CoreDatabase } from '../db';
import { deriveInitialStudentPassword, hashPassword, verifyPassword } from '../password';
import { commitRosterImport } from '../roster-service';
import { verifySessionToken } from '../session-token';

function createInMemoryCoreDb(): {
  db: CoreDatabase;
  tables: Map<string, Map<string, Record<string, unknown>>>;
} {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();

  const getTable = (name: string) => {
    let table = tables.get(name);
    if (!table) {
      table = new Map();
      tables.set(name, table);
    }
    return table;
  };

  const db: CoreDatabase = {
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

  return { db, tables };
}

describe('password & auth refactor', () => {
  const SESSION_SECRET = 'vitest-ephemeral-session-secret-only';

  it('密码加盐哈希与常量时间校验正常，且学号初始密码取后 6 位', () => {
    const { passwordHash, passwordSalt } = hashPassword('Abc123456');
    expect(passwordSalt).toHaveLength(32);
    expect(verifyPassword('Abc123456', passwordHash, passwordSalt)).toBe(true);
    expect(verifyPassword('WrongPass', passwordHash, passwordSalt)).toBe(false);
    expect(deriveInitialStudentPassword('2026010203')).toBe('010203');
    expect(deriveInitialStudentPassword('1234')).toBe('1234');
  });

  it('环境变量冷启动幂等引导首位 system_admin，已有管理员后忽略环境变量', async () => {
    const { db, tables } = createInMemoryCoreDb();

    const first = await loginByPassword(
      db,
      { accountNo: 'root_admin', password: 'InitPassword!1' },
      {
        sessionSecret: SESSION_SECRET,
        initAdminAccount: 'root_admin',
        initAdminPassword: 'InitPassword!1',
      }
    );

    expect(first.mustChangePassword).toBe(true);
    expect(first.sessionProfile.user.baseRole).toBe('system_admin');
    expect(verifySessionToken(first.token, { secret: SESSION_SECRET }).userId).toBe(
      first.sessionProfile.user.id
    );

    // 已有 system_admin 后，换用新的环境变量账号尝试引导将被忽略并报错
    await expect(
      loginByPassword(
        db,
        { accountNo: 'second_admin', password: 'SecondPassword!2' },
        {
          sessionSecret: SESSION_SECRET,
          initAdminAccount: 'second_admin',
          initAdminPassword: 'SecondPassword!2',
        }
      )
    ).rejects.toThrow();

    expect(tables.get('users')?.size).toBe(1);
  });

  it('花名册导入为新学生生成学号后 6 位初始密码，微信绑定校验防冒领与冲突拦截', async () => {
    const { db, tables } = createInMemoryCoreDb();
    const teacher: User = {
      id: 'usr_teacher',
      accountNo: 'T001',
      name: '张老师',
      baseRole: 'teacher',
      status: 'active',
      createdAt: 1000,
      updatedAt: 1000,
    };
    await db.collection('users').doc(teacher.id).set({ data: teacher as unknown as Record<string, unknown> });

    await commitRosterImport(db, teacher.id, [
      { studentNo: '2026001234', name: '李明', orgName: '软件2601班' },
      { studentNo: '2026005678', name: '王芳', orgName: '软件2601班' },
    ]);

    // 未绑定微信静默登录返回 bound: false
    const unboundRes = await loginByWechat(db, { FROM_OPENID: 'wx_open_1' });
    expect(unboundRes).toEqual({ bound: false });

    // 错误密码无法绑定
    await expect(
      bindWechat(db, { accountNo: '2026001234', password: 'wrong' }, { FROM_OPENID: 'wx_open_1' })
    ).rejects.toThrow();

    // 正确初始密码（后 6 位 001234）绑定成功
    const boundRes = await bindWechat(
      db,
      { accountNo: '2026001234', password: '001234' },
      { FROM_OPENID: 'wx_open_1', FROM_UNIONID: 'wx_union_1' }
    );
    expect(boundRes.bound).toBe(true);
    expect(boundRes.mustChangePassword).toBe(true);
    expect(boundRes.sessionProfile.user.accountNo).toBe('2026001234');

    // 同一微信尝试绑定第二个学生账号：冲突拦截
    await expect(
      bindWechat(
        db,
        { accountNo: '2026005678', password: '005678' },
        { FROM_OPENID: 'wx_open_1' }
      )
    ).rejects.toThrow();

    // 另一个微信尝试绑定已被占用的学生账号：冲突拦截
    await expect(
      bindWechat(
        db,
        { accountNo: '2026001234', password: '001234' },
        { FROM_OPENID: 'wx_open_other' }
      )
    ).rejects.toThrow();

    // 已绑定微信静默登录直接返回 sessionProfile
    const silentRes = await loginByWechat(db, { OPENID: 'wx_open_1' });
    expect(silentRes.bound).toBe(true);

    // 改密与解绑微信
    const changed = await changePassword(db, boundRes.sessionProfile.user.id, {
      newPassword: 'NewSecurePassword99',
    });
    expect(changed.sessionProfile.user.mustChangePassword).toBe(false);

    await unbindWechat(db, boundRes.sessionProfile.user.id);
    const afterUnbind = await loginByWechat(db, { OPENID: 'wx_open_1' });
    expect(afterUnbind).toEqual({ bound: false });

    // 管理员重置密码置 mustChangePassword: true
    const admin: User = {
      id: 'usr_admin',
      accountNo: 'admin',
      name: '管理员',
      baseRole: 'system_admin',
      status: 'active',
      createdAt: 1000,
      updatedAt: 1000,
    };
    await db.collection('users').doc(admin.id).set({ data: admin as unknown as Record<string, unknown> });

    const reset = await adminResetPassword(db, admin.id, {
      targetUserId: boundRes.sessionProfile.user.id,
    });
    expect(reset.mustChangePassword).toBe(true);
    expect((tables.get('auditLogs')?.size ?? 0) > 0).toBe(true);
  });
});
