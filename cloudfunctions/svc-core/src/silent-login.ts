import { randomUUID } from 'node:crypto';
import type { User } from '@qingning/shared';
import type { CoreDatabase } from './db';

export interface SilentLoginContext {
  unionId?: string;
  miniProgramOpenId?: string;
}

export interface SilentLoginResult {
  user: User;
  isNewUser: boolean;
  unionIdPending: boolean;
}

/**
 * 小程序端静默登录：
 * 1. 优先读取 UNIONID 映射 users 记录；
 * 2. 若历史用户仅通过 miniProgramOpenId 存在且本次携带 UNIONID，自动补全 unionId 并清除 unionIdPending；
 * 3. 若未绑定微信开放平台无 UNIONID，降级以 miniProgramOpenId 映射并打标记 unionIdPending: true，绝不崩溃。
 */
export async function silentLogin(
  db: CoreDatabase,
  wxContext: SilentLoginContext,
  now: () => number = Date.now
): Promise<SilentLoginResult> {
  const unionId = wxContext.unionId?.trim() || '';
  const miniProgramOpenId = wxContext.miniProgramOpenId?.trim() || '';

  if (!unionId && !miniProgramOpenId) {
    throw new Error('Missing WeChat identity context (UNIONID or OPENID).');
  }

  const usersCol = db.collection('users');
  const ts = now();

  // 1. 优先按 unionId 查重
  if (unionId) {
    const byUnion = await usersCol.where({ unionId }).limit(1).get();
    if (byUnion.data.length > 0) {
      const existing = byUnion.data[0] as User;
      if (miniProgramOpenId && existing.miniProgramOpenId !== miniProgramOpenId) {
        await usersCol.doc(existing.id).update({
          data: { miniProgramOpenId, unionIdPending: false, updatedAt: ts },
        });
        return {
          user: { ...existing, miniProgramOpenId, unionIdPending: false, updatedAt: ts },
          isNewUser: false,
          unionIdPending: false,
        };
      }
      return {
        user: existing,
        isNewUser: false,
        unionIdPending: Boolean(existing.unionIdPending),
      };
    }
  }

  // 2. 降级按 miniProgramOpenId 查重
  if (miniProgramOpenId) {
    const byOpenId = await usersCol.where({ miniProgramOpenId }).limit(1).get();
    if (byOpenId.data.length > 0) {
      const existing = byOpenId.data[0] as User;
      if (unionId && existing.unionId !== unionId) {
        await usersCol.doc(existing.id).update({
          data: { unionId, unionIdPending: false, updatedAt: ts },
        });
        return {
          user: { ...existing, unionId, unionIdPending: false, updatedAt: ts },
          isNewUser: false,
          unionIdPending: false,
        };
      }
      return {
        user: existing,
        isNewUser: false,
        unionIdPending: Boolean(existing.unionIdPending),
      };
    }
  }

  // 3. 创建新用户（无 unionId 时打标记 unionIdPending: true）
  const id = `usr_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
  const unionIdPending = !unionId;
  const newUser: User = {
    id,
    ...(unionId ? { unionId } : {}),
    unionIdPending,
    ...(miniProgramOpenId ? { miniProgramOpenId } : {}),
    name: '',
    baseRole: 'student',
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
  };

  await usersCol.doc(id).set({ data: newUser as unknown as Record<string, unknown> });

  return {
    user: newUser,
    isNewUser: true,
    unionIdPending,
  };
}
