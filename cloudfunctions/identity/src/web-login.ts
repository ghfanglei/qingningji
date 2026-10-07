import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';

type Database = { collection(name: string): any; runTransaction<T>(work: (transaction: Database) => Promise<T>): Promise<T> };
type Challenge = { id: string; verifierHash: string; status: 'pending' | 'confirmed' | 'used'; expiresAt: string; userId?: string };
type WebSession = { id: string; userId: string; expiresAt: string; revokedAt?: string };

const token = () => randomBytes(32).toString('base64url');
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const equalHash = (left: string, right: string) => {
  const a = Buffer.from(left, 'hex');
  const b = Buffer.from(right, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
};

export function createWebLoginService({ database, now = () => new Date() }: { database: Database; now?: () => Date }) {
  return {
    async start() {
      const challengeId = randomBytes(16).toString('base64url');
      const verifier = token();
      const expiresAt = new Date(now().getTime() + 5 * 60_000).toISOString();
      const challenge: Challenge = { id: challengeId, verifierHash: hash(verifier), status: 'pending', expiresAt };
      await database.collection('webLoginChallenges').doc(challengeId).set({ data: challenge });
      return { challengeId, verifier, expiresAt };
    },
    async confirm({ challengeId, userId }: { challengeId: string; userId: string }) {
      if (!challengeId || !userId) throw new Error('Login challenge and account are required.');
      return database.runTransaction(async (transaction) => {
        const ref = transaction.collection('webLoginChallenges').doc(challengeId);
        const challenge = (await ref.get()).data as Challenge | undefined;
        if (!challenge || challenge.expiresAt <= now().toISOString()) throw new Error('Login QR has expired.');
        if (challenge.status !== 'pending') throw new Error('Login QR has already been used.');
        await ref.update({ data: { status: 'confirmed', userId } });
        return { status: 'confirmed' as const };
      });
    },
    async poll({ challengeId, verifier }: { challengeId: string; verifier: string }) {
      if (!challengeId || !verifier) throw new Error('Login challenge is invalid.');
      return database.runTransaction(async (transaction) => {
        const ref = transaction.collection('webLoginChallenges').doc(challengeId);
        const challenge = (await ref.get()).data as Challenge | undefined;
        if (!challenge || !equalHash(hash(verifier), challenge.verifierHash)) throw new Error('Login challenge is invalid.');
        if (challenge.expiresAt <= now().toISOString()) throw new Error('Login QR has expired.');
        if (challenge.status === 'used') throw new Error('Login QR has already been used.');
        if (challenge.status === 'pending') return { status: 'pending' as const };
        if (!challenge.userId) throw new Error('Confirmed login has no account.');
        const sessionToken = token();
        const session: WebSession = {
          id: hash(sessionToken), userId: challenge.userId,
          expiresAt: new Date(now().getTime() + 8 * 60 * 60_000).toISOString(),
        };
        await transaction.collection('webSessions').doc(session.id).set({ data: session });
        await ref.update({ data: { status: 'used' } });
        return { status: 'confirmed' as const, sessionToken, expiresAt: session.expiresAt };
      });
    },
    async authenticate(sessionToken: string) {
      if (!sessionToken) throw new Error('Web session is required.');
      const session = (await database.collection('webSessions').doc(hash(sessionToken)).get()).data as WebSession | undefined;
      if (!session || session.revokedAt || session.expiresAt <= now().toISOString()) throw new Error('Web session is invalid or expired.');
      return { userId: session.userId, expiresAt: session.expiresAt };
    },
    async logout(sessionToken: string) {
      if (!sessionToken) return;
      const ref = database.collection('webSessions').doc(hash(sessionToken));
      if ((await ref.get()).data) await ref.update({ data: { revokedAt: now().toISOString() } });
    },
  };
}
