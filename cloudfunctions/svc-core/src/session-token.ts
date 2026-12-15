import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const DEFAULT_SESSION_TTL_MS = 8 * 60 * 60 * 1000;

export interface SessionTokenPayload {
  uid: string;
  iat: number;
  exp: number;
  jti: string;
}

export interface SignedSessionToken {
  token: string;
  expiresAt: number;
}

export function resolveSessionSecret(overrideSecret?: string): string {
  const secret = (overrideSecret ?? process.env.WEB_SESSION_SECRET ?? '').trim();
  if (!secret) {
    throw new Error('WEB_SESSION_SECRET environment variable is not configured');
  }
  return secret;
}

export function signSessionToken(
  userId: string,
  options: {
    secret?: string;
    ttlMs?: number;
    now?: number;
  } = {}
): SignedSessionToken {
  const secret = resolveSessionSecret(options.secret);
  const now = options.now ?? Date.now();
  const ttlMs = options.ttlMs ?? DEFAULT_SESSION_TTL_MS;
  const expiresAt = now + ttlMs;

  const payload: SessionTokenPayload = {
    uid: userId,
    iat: now,
    exp: expiresAt,
    jti: randomBytes(12).toString('base64url'),
  };

  const encodedPayload = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = createHmac('sha256', secret).update(encodedPayload).digest('base64url');

  return {
    token: `v2.${encodedPayload}.${sig}`,
    expiresAt,
  };
}

export function verifySessionToken(
  token: string,
  options: {
    secret?: string;
    now?: number;
  } = {}
): { userId: string; expiresAt: number } {
  const secret = resolveSessionSecret(options.secret);
  const now = options.now ?? Date.now();
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'v2') {
    throw new Error('Invalid session token format');
  }

  const [, encodedPayload, providedSig] = parts;
  const expectedSig = createHmac('sha256', secret).update(encodedPayload).digest('base64url');

  const a = Buffer.from(providedSig, 'utf8');
  const b = Buffer.from(expectedSig, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new Error('Invalid session token signature');
  }

  const payload = JSON.parse(
    Buffer.from(encodedPayload, 'base64url').toString('utf8')
  ) as SessionTokenPayload;

  if (!payload.uid || typeof payload.exp !== 'number' || payload.exp <= now) {
    throw new Error('Session token has expired');
  }

  return {
    userId: payload.uid,
    expiresAt: payload.exp,
  };
}
