import type { User } from '../domain/types';
import { PermissionDeniedError } from '../permissions/guard';

interface NodeCryptoSubset {
  createHmac(
    algorithm: string,
    key: string
  ): {
    update(data: string): { digest(encoding: 'hex'): string };
  };
  timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean;
}

function getNodeCrypto(): NodeCryptoSubset {
  const proc = (globalThis as {
    process?: { getBuiltinModule?: (id: string) => unknown };
  }).process;
  const builtin = proc?.getBuiltinModule?.('node:crypto');
  if (builtin) {
    return builtin as NodeCryptoSubset;
  }
  // CloudBase Node 20 CJS 运行时回退
  // eslint-disable-next-line @typescript-eslint/no-implied-eval
  const dynamicRequire = typeof require === 'function' ? require : undefined;
  if (dynamicRequire) {
    return dynamicRequire('node:crypto') as NodeCryptoSubset;
  }
  throw new Error('node:crypto is only available in Node.js server runtime');
}

export const INTERNAL_AUTH_TTL_MS = 5 * 60 * 1000;

export interface InternalAuthToken {
  userId: string;
  timestamp: number;
  signature: string;
}

export interface InternalAuthOptions {
  secret?: string;
  now?: number;
  ttlMs?: number;
}

export interface RawServerWxContext {
  FROM_OPENID?: string;
  OPENID?: string;
  FROM_UNIONID?: string;
  UNIONID?: string;
  miniProgramOpenId?: string;
  unionId?: string;
}

export interface NormalizedServerWxContext {
  miniProgramOpenId: string;
  unionId: string;
}

export interface MinimalUserLookupDatabase {
  collection(name: string): {
    where(query: Record<string, unknown>): {
      limit(n: number): {
        get(): Promise<{ data: unknown[] }>;
      };
    };
  };
}

export interface ServerRuntimeContext {
  wxContext?: RawServerWxContext;
  internalAuthSecret?: string;
  now?: () => number;
}

export interface ResolveRequestActorInput {
  action: string;
  internalAuth?: unknown;
  serverWxContext?: RawServerWxContext;
  publicActions?: ReadonlySet<string>;
  internalAuthSecret?: string;
  now?: number;
}

export interface ResolvedRequestActor {
  actorId: string;
  isInternal: boolean;
  wxContext: NormalizedServerWxContext;
}

function getInternalSecret(explicitSecret?: string): string {
  const secret = (explicitSecret ?? process.env.INTERNAL_SERVICE_SECRET ?? '').trim();
  if (!secret) {
    throw new Error('INTERNAL_SERVICE_SECRET environment variable is not configured');
  }
  return secret;
}

function computeInternalSignature(
  action: string,
  userId: string,
  timestamp: number,
  secret: string
): string {
  const { createHmac } = getNodeCrypto();
  const payload = `${action}\n${userId}\n${timestamp}`;
  return createHmac('sha256', secret).update(payload).digest('hex');
}

/**
 * 为内部云函数间调用签发 HMAC-SHA256 凭证（5 分钟有效期）。
 */
export function signInternalAuth(
  action: string,
  userId: string,
  options: InternalAuthOptions = {}
): InternalAuthToken {
  const secret = getInternalSecret(options.secret);
  const timestamp = options.now ?? Date.now();
  const signature = computeInternalSignature(action, userId, timestamp, secret);
  return {
    userId,
    timestamp,
    signature,
  };
}

/**
 * 校验内部云函数间调用的 HMAC-SHA256 凭证（校验 action、userId、timestamp 与 5 分钟有效期）。
 */
export function verifyInternalAuth(
  action: string,
  auth: unknown,
  options: InternalAuthOptions = {}
): { valid: true; userId: string } | { valid: false; reason: string } {
  const secret = (options.secret ?? process.env.INTERNAL_SERVICE_SECRET ?? '').trim();
  if (!secret) {
    return { valid: false, reason: 'INTERNAL_SERVICE_SECRET is not configured' };
  }

  if (!auth || typeof auth !== 'object') {
    return { valid: false, reason: 'Missing internal auth payload' };
  }

  const candidate = auth as Record<string, unknown>;
  const userId = typeof candidate.userId === 'string' ? candidate.userId : null;
  const timestamp = typeof candidate.timestamp === 'number' ? candidate.timestamp : NaN;
  const signature = typeof candidate.signature === 'string' ? candidate.signature.trim() : '';

  if (userId === null || !Number.isFinite(timestamp) || timestamp <= 0 || !signature) {
    return { valid: false, reason: 'Malformed internal auth payload' };
  }

  const now = options.now ?? Date.now();
  const ttlMs = options.ttlMs ?? INTERNAL_AUTH_TTL_MS;
  if (Math.abs(now - timestamp) > ttlMs) {
    return { valid: false, reason: 'Internal auth token has expired' };
  }

  const { timingSafeEqual } = getNodeCrypto();
  const expectedHex = computeInternalSignature(action, userId, timestamp, secret);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  const actualBuf = Buffer.from(signature, 'hex');
  if (expectedBuf.length !== actualBuf.length || !timingSafeEqual(expectedBuf, actualBuf)) {
    return { valid: false, reason: 'Invalid internal auth signature' };
  }

  return { valid: true, userId };
}

/**
 * 从 cloud.getWXContext() 提取服务端可信微信上下文（严禁使用客户端传入的 event.wxContext）。
 */
export function extractServerWechatContext(
  rawWxContext?: RawServerWxContext
): NormalizedServerWxContext {
  const ctx = rawWxContext ?? {};
  const miniProgramOpenId = (
    ctx.FROM_OPENID ||
    ctx.OPENID ||
    ctx.miniProgramOpenId ||
    ''
  ).trim();
  const unionId = (
    ctx.FROM_UNIONID ||
    ctx.UNIONID ||
    ctx.unionId ||
    ''
  ).trim();
  return { miniProgramOpenId, unionId };
}

function isBoundAccount(user: User): boolean {
  return Boolean(
    user.accountNo?.trim() ||
      user.studentNo?.trim() ||
      user.baseRole === 'system_admin' ||
      user.baseRole === 'teacher'
  );
}

async function lookupBoundUserByWechat(
  db: MinimalUserLookupDatabase,
  wxContext: NormalizedServerWxContext
): Promise<User | null> {
  const seen = new Map<string, User>();
  const collect = (rows: unknown[]) => {
    for (const raw of rows) {
      const u = raw as User;
      if (u && u.id) {
        seen.set(u.id, u);
      }
    }
  };

  if (wxContext.unionId) {
    const [r1, r2] = await Promise.all([
      db.collection('users').where({ wechatUnionId: wxContext.unionId }).limit(5).get(),
      db.collection('users').where({ unionId: wxContext.unionId }).limit(5).get(),
    ]);
    collect(r1.data);
    collect(r2.data);
  }

  if (wxContext.miniProgramOpenId) {
    const [r1, r2] = await Promise.all([
      db.collection('users').where({ wechatOpenId: wxContext.miniProgramOpenId }).limit(5).get(),
      db.collection('users').where({ miniProgramOpenId: wxContext.miniProgramOpenId }).limit(5).get(),
    ]);
    collect(r1.data);
    collect(r2.data);
  }

  const bound = [...seen.values()].find(isBoundAccount);
  return bound ?? null;
}

/**
 * 服务端强制真实身份解析：
 * - 若携带 _internalAuth，必须验签通过方信任其 userId，验签失败直接拒绝；
 * - 否则视为小程序直调，忽略客户端 event.userId，公开接口放行，受保护接口通过真实 wxContext 反查已绑定活跃用户。
 */
export async function resolveRequestActor(
  db: MinimalUserLookupDatabase,
  input: ResolveRequestActorInput
): Promise<ResolvedRequestActor> {
  const wxContext = extractServerWechatContext(input.serverWxContext);

  if (input.internalAuth !== undefined && input.internalAuth !== null) {
    const verified = verifyInternalAuth(input.action, input.internalAuth, {
      secret: input.internalAuthSecret,
      now: input.now,
    });
    if (!verified.valid) {
      throw new PermissionDeniedError(
        `内部服务鉴权失败: ${verified.reason}`,
        401,
        'INVALID_INTERNAL_AUTH'
      );
    }
    return {
      actorId: verified.userId,
      isInternal: true,
      wxContext,
    };
  }

  if (input.publicActions?.has(input.action)) {
    return {
      actorId: '',
      isInternal: false,
      wxContext,
    };
  }

  if (!wxContext.miniProgramOpenId && !wxContext.unionId) {
    throw new PermissionDeniedError(
      '缺少可信微信身份上下文，禁止未鉴权访问',
      401,
      'MISSING_WECHAT_CONTEXT'
    );
  }

  const boundUser = await lookupBoundUserByWechat(db, wxContext);
  if (!boundUser) {
    throw new PermissionDeniedError(
      '当前微信尚未绑定有效账号，请先完成账号绑定',
      401,
      'UNBOUND_WECHAT_USER'
    );
  }
  if (boundUser.status !== 'active') {
    throw new PermissionDeniedError('当前账号已被禁用', 403, 'USER_DISABLED');
  }

  return {
    actorId: boundUser.id,
    isInternal: false,
    wxContext,
  };
}
