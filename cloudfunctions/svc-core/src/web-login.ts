import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { CoreDatabase } from './db';

export interface WebLoginChallenge {
  id: string;
  verifierHash: string;
  status: 'pending' | 'confirmed' | 'used';
  expiresAt: number;
  userId?: string;
  createdAt: number;
}

export interface WebSession {
  id: string;
  tokenHash: string;
  userId: string;
  expiresAt: number;
  revokedAt?: number;
  createdAt: number;
}

export interface WebLoginServiceOptions {
  database: CoreDatabase;
  createQrCode?: (scene: string) => Promise<string | null>;
  authorizeUser?: (userId: string) => Promise<void>;
  now?: () => number;
}

const CHALLENGE_TTL_MS = 5 * 60_000;
const SESSION_TTL_MS = 8 * 60 * 60_000;

const generateToken = () => randomBytes(32).toString('base64url');
const hashToken = (value: string) => createHash('sha256').update(value).digest('hex');
const safeEqualHash = (leftHex: string, rightHex: string) => {
  const a = Buffer.from(leftHex, 'hex');
  const b = Buffer.from(rightHex, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
};

export function createWebLoginService({
  database,
  createQrCode,
  authorizeUser,
  now = Date.now,
}: WebLoginServiceOptions) {
  return {
    async start() {
      const current = now();
      const challengeId = randomBytes(16).toString('base64url');
      const verifier = generateToken();
      const expiresAt = current + CHALLENGE_TTL_MS;

      const challenge: WebLoginChallenge = {
        id: challengeId,
        verifierHash: hashToken(verifier),
        status: 'pending',
        expiresAt,
        createdAt: current,
      };

      await database
        .collection('webLoginChallenges')
        .doc(challengeId)
        .set({ data: challenge as unknown as Record<string, unknown> });

      const qrCodeDataUrl = createQrCode ? await createQrCode(challengeId) : null;

      return {
        challengeId,
        verifier,
        expiresAt,
        qrCodeDataUrl,
      };
    },

    async confirm({ challengeId, userId }: { challengeId: string; userId: string }) {
      if (!challengeId || !userId) {
        throw new Error('Login challenge and account are required.');
      }
      if (authorizeUser) {
        await authorizeUser(userId);
      }

      return database.runTransaction(async (tx) => {
        const ref = tx.collection('webLoginChallenges').doc(challengeId);
        const challenge = (await ref.get()).data as WebLoginChallenge | undefined;

        if (!challenge || challenge.expiresAt <= now()) {
          throw new Error('Login QR has expired.');
        }
        if (challenge.status !== 'pending') {
          throw new Error('Login QR has already been used.');
        }

        await ref.update({ data: { status: 'confirmed', userId } });
        return { status: 'confirmed' as const };
      });
    },

    async poll({ challengeId, verifier }: { challengeId: string; verifier: string }) {
      if (!challengeId || !verifier) {
        throw new Error('Login challenge is invalid.');
      }

      return database.runTransaction(async (tx) => {
        const ref = tx.collection('webLoginChallenges').doc(challengeId);
        const challenge = (await ref.get()).data as WebLoginChallenge | undefined;

        if (!challenge || !safeEqualHash(hashToken(verifier), challenge.verifierHash)) {
          throw new Error('Login challenge is invalid.');
        }
        if (challenge.expiresAt <= now()) {
          throw new Error('Login QR has expired.');
        }
        if (challenge.status === 'used') {
          throw new Error('Login QR has already been used.');
        }
        if (challenge.status === 'pending') {
          return { status: 'pending' as const };
        }
        if (!challenge.userId) {
          throw new Error('Confirmed login has no account.');
        }
        if (authorizeUser) {
          await authorizeUser(challenge.userId);
        }

        const current = now();
        const sessionToken = generateToken();
        const tokenHash = hashToken(sessionToken);
        const session: WebSession = {
          id: tokenHash,
          tokenHash,
          userId: challenge.userId,
          expiresAt: current + SESSION_TTL_MS,
          createdAt: current,
        };

        await tx
          .collection('webSessions')
          .doc(tokenHash)
          .set({ data: session as unknown as Record<string, unknown> });
        await ref.update({ data: { status: 'used' } });

        return {
          status: 'confirmed' as const,
          sessionToken,
          expiresAt: session.expiresAt,
        };
      });
    },

    async authenticate(sessionToken: string) {
      if (!sessionToken) {
        throw new Error('Web session is required.');
      }
      const tokenHash = hashToken(sessionToken);
      const session = (await database.collection('webSessions').doc(tokenHash).get()).data as
        | WebSession
        | undefined;

      if (!session || session.revokedAt != null || session.expiresAt <= now()) {
        throw new Error('Web session is invalid or expired.');
      }
      if (authorizeUser) {
        await authorizeUser(session.userId);
      }

      return {
        userId: session.userId,
        expiresAt: session.expiresAt,
      };
    },

    async logout(sessionToken: string) {
      if (!sessionToken) return;
      const tokenHash = hashToken(sessionToken);
      const ref = database.collection('webSessions').doc(tokenHash);
      const existing = (await ref.get()).data as WebSession | undefined;
      if (existing && existing.revokedAt == null) {
        await ref.update({ data: { revokedAt: now() } });
      }
    },
  };
}
