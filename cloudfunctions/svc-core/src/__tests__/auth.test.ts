import { describe, expect, it } from 'vitest';
import type { CoreDatabase } from '../db';
import { silentLogin } from '../silent-login';
import { createWebLoginService } from '../web-login';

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

describe('silentLogin (UnionID / OpenID fallback)', () => {
  it('优先使用 UNIONID 创建并复用 users 记录', async () => {
    const { db } = createInMemoryCoreDb();
    const first = await silentLogin(db, {
      unionId: 'union-abc',
      miniProgramOpenId: 'mp-open-1',
    });

    expect(first.isNewUser).toBe(true);
    expect(first.unionIdPending).toBe(false);
    expect(first.user.unionId).toBe('union-abc');

    const second = await silentLogin(db, {
      unionId: 'union-abc',
      miniProgramOpenId: 'mp-open-1',
    });
    expect(second.isNewUser).toBe(false);
    expect(second.user.id).toBe(first.user.id);
  });

  it('无 UNIONID 时降级以 miniProgramOpenId 映射并标记 unionIdPending: true，不崩溃', async () => {
    const { db } = createInMemoryCoreDb();
    const fallback = await silentLogin(db, {
      miniProgramOpenId: 'mp-only-open-1',
    });

    expect(fallback.isNewUser).toBe(true);
    expect(fallback.unionIdPending).toBe(true);
    expect(fallback.user.miniProgramOpenId).toBe('mp-only-open-1');
    expect(fallback.user.unionIdPending).toBe(true);

    // 后续绑定开放平台拿到 UNIONID 时自动补全并清除 unionIdPending
    const upgraded = await silentLogin(db, {
      unionId: 'union-later',
      miniProgramOpenId: 'mp-only-open-1',
    });
    expect(upgraded.isNewUser).toBe(false);
    expect(upgraded.user.id).toBe(fallback.user.id);
    expect(upgraded.user.unionId).toBe('union-later');
    expect(upgraded.unionIdPending).toBe(false);
  });

  it('UnionID 与 OpenID 均缺失时抛出明确错误', async () => {
    const { db } = createInMemoryCoreDb();
    await expect(silentLogin(db, {})).rejects.toThrow('Missing WeChat identity context');
  });
});

describe('createWebLoginService (Web QR login, replay & expiry)', () => {
  it('完整扫码登录闭环：挑战确认 -> 换取 8 小时 Session（库内仅存 tokenHash）-> 鉴权 -> 登出', async () => {
    let clock = 1_700_000_000_000;
    const { db, tables } = createInMemoryCoreDb();
    const service = createWebLoginService({
      database: db,
      createQrCode: async (scene) => `data:image/png;base64,qr_${scene}`,
      now: () => clock,
    });

    const started = await service.start();
    expect(started.qrCodeDataUrl).toContain(started.challengeId);

    // 未确认前轮询返回 pending
    const pendingPoll = await service.poll({
      challengeId: started.challengeId,
      verifier: started.verifier,
    });
    expect(pendingPoll).toEqual({ status: 'pending' });

    // 小程序扫码确认
    const confirmed = await service.confirm({
      challengeId: started.challengeId,
      userId: 'user-123',
    });
    expect(confirmed.status).toBe('confirmed');

    // Web 轮询换取 sessionToken
    const polled = await service.poll({
      challengeId: started.challengeId,
      verifier: started.verifier,
    });
    expect(polled.status).toBe('confirmed');
    if (polled.status !== 'confirmed') throw new Error('expected confirmed');
    expect(polled.sessionToken).toBeTruthy();

    // 数据库 webSessions 仅存 tokenHash，不存明文 sessionToken
    const sessionsTable = tables.get('webSessions')!;
    expect(sessionsTable.size).toBe(1);
    const storedSession = Array.from(sessionsTable.values())[0];
    expect(storedSession.tokenHash).toBeTruthy();
    expect(storedSession.tokenHash).not.toBe(polled.sessionToken);

    // 7 小时后仍有效
    clock += 7 * 60 * 60_000;
    const authResult = await service.authenticate(polled.sessionToken);
    expect(authResult.userId).toBe('user-123');

    // 8 小时到期后失效
    clock += 60 * 60_000 + 1;
    await expect(service.authenticate(polled.sessionToken)).rejects.toThrow(
      'Web session is invalid or expired.'
    );
  });

  it('登录挑战超过 5 分钟过期被拒绝', async () => {
    let clock = 1_700_000_000_000;
    const { db } = createInMemoryCoreDb();
    const service = createWebLoginService({ database: db, now: () => clock });

    const started = await service.start();
    clock += 5 * 60_000 + 1;

    await expect(
      service.confirm({ challengeId: started.challengeId, userId: 'user-1' })
    ).rejects.toThrow('Login QR has expired.');

    await expect(
      service.poll({ challengeId: started.challengeId, verifier: started.verifier })
    ).rejects.toThrow('Login QR has expired.');
  });

  it('登录挑战防重放：已使用后的 challenge 再次 confirm 或 poll 均被拦截', async () => {
    const clock = 1_700_000_000_000;
    const { db } = createInMemoryCoreDb();
    const service = createWebLoginService({ database: db, now: () => clock });

    const started = await service.start();
    await service.confirm({ challengeId: started.challengeId, userId: 'user-1' });
    await service.poll({ challengeId: started.challengeId, verifier: started.verifier });

    await expect(
      service.confirm({ challengeId: started.challengeId, userId: 'user-2' })
    ).rejects.toThrow('Login QR has already been used.');

    await expect(
      service.poll({ challengeId: started.challengeId, verifier: started.verifier })
    ).rejects.toThrow('Login QR has already been used.');
  });

  it('logout 后立即使 Session 失效', async () => {
    const clock = 1_700_000_000_000;
    const { db } = createInMemoryCoreDb();
    const service = createWebLoginService({ database: db, now: () => clock });

    const started = await service.start();
    await service.confirm({ challengeId: started.challengeId, userId: 'user-1' });
    const polled = await service.poll({
      challengeId: started.challengeId,
      verifier: started.verifier,
    });
    if (polled.status !== 'confirmed') throw new Error('expected confirmed');

    await service.logout(polled.sessionToken);
    await expect(service.authenticate(polled.sessionToken)).rejects.toThrow(
      'Web session is invalid or expired.'
    );
  });
});
