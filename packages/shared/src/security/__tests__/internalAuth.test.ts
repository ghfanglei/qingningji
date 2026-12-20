import { describe, expect, it } from 'vitest';
import {
  INTERNAL_AUTH_TTL_MS,
  PermissionDeniedError,
  resolveRequestActor,
  signInternalAuth,
  verifyInternalAuth,
} from '../../index';

function createLookupDb(users: Array<Record<string, unknown>>) {
  return {
    collection(name: string) {
      return {
        where(query: Record<string, unknown>) {
          return {
            limit(n: number) {
              return {
                async get() {
                  if (name !== 'users') return { data: [] };
                  const matched = users
                    .filter((u) => Object.entries(query).every(([k, v]) => u[k] === v))
                    .slice(0, n);
                  return { data: matched };
                },
              };
            },
          };
        },
      };
    },
  };
}

describe('internalAuth & resolveRequestActor', () => {
  const SECRET = 'vitest-ephemeral-internal-secret';

  it('_internalAuth 验签通过，篡改 action / userId / signature 或超过 5 分钟有效期均被拒绝', () => {
    const baseTime = 1_750_000_000_000;
    const token = signInternalAuth('task.mine', 'usr_stu_1', {
      secret: SECRET,
      now: baseTime,
    });

    // 有效期内正常验签
    expect(
      verifyInternalAuth('task.mine', token, {
        secret: SECRET,
        now: baseTime + INTERNAL_AUTH_TTL_MS - 1000,
      })
    ).toEqual({ valid: true, userId: 'usr_stu_1' });

    // 超过 5 分钟过期被拒
    const expired = verifyInternalAuth('task.mine', token, {
      secret: SECRET,
      now: baseTime + INTERNAL_AUTH_TTL_MS + 1,
    });
    expect(expired.valid).toBe(false);

    // 篡改 action 被拒
    expect(
      verifyInternalAuth('task.grade', token, {
        secret: SECRET,
        now: baseTime + 1000,
      }).valid
    ).toBe(false);

    // 篡改 userId 被拒
    expect(
      verifyInternalAuth(
        'task.mine',
        { ...token, userId: 'usr_admin' },
        { secret: SECRET, now: baseTime + 1000 }
      ).valid
    ).toBe(false);

    // 密钥不匹配被拒
    expect(
      verifyInternalAuth('task.mine', token, {
        secret: 'wrong-secret',
        now: baseTime + 1000,
      }).valid
    ).toBe(false);
  });

  it('resolveRequestActor 忽略伪造 userId，仅信任 _internalAuth 或真实服务端 wxContext', async () => {
    const db = createLookupDb([
      {
        id: 'usr_real_student',
        accountNo: '20260001',
        name: '真实学生',
        baseRole: 'student',
        status: 'active',
        wechatOpenId: 'real_open_id',
        wechatUnionId: 'real_union_id',
      },
    ]);

    // 通过真实服务端 wxContext（FROM_OPENID || OPENID）解析到真实用户
    const fromWx = await resolveRequestActor(db, {
      action: 'task.mine',
      serverWxContext: { FROM_OPENID: 'real_open_id' },
    });
    expect(fromWx.actorId).toBe('usr_real_student');
    expect(fromWx.isInternal).toBe(false);

    // 未绑定微信调用受保护接口被拒绝
    await expect(
      resolveRequestActor(db, {
        action: 'task.mine',
        serverWxContext: { OPENID: 'unknown_open_id' },
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 过期 _internalAuth 即使同时存在真实 wxContext 也直接拒绝（不允许静默降级）
    const expiredToken = signInternalAuth('task.mine', 'usr_admin', {
      secret: SECRET,
      now: 1_000_000,
    });
    await expect(
      resolveRequestActor(db, {
        action: 'task.mine',
        internalAuth: expiredToken,
        serverWxContext: { FROM_OPENID: 'real_open_id' },
        internalAuthSecret: SECRET,
        now: 1_000_000 + INTERNAL_AUTH_TTL_MS + 10_000,
      })
    ).rejects.toThrowError(PermissionDeniedError);
  });
});
