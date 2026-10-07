"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createWebLoginService = createWebLoginService;
const node_crypto_1 = require("node:crypto");
const token = () => (0, node_crypto_1.randomBytes)(32).toString('base64url');
const hash = (value) => (0, node_crypto_1.createHash)('sha256').update(value).digest('hex');
const equalHash = (left, right) => {
    const a = Buffer.from(left, 'hex');
    const b = Buffer.from(right, 'hex');
    return a.length === b.length && (0, node_crypto_1.timingSafeEqual)(a, b);
};
function createWebLoginService({ database, now = () => new Date() }) {
    return {
        async start() {
            const challengeId = (0, node_crypto_1.randomBytes)(16).toString('base64url');
            const verifier = token();
            const expiresAt = new Date(now().getTime() + 5 * 60_000).toISOString();
            const challenge = { id: challengeId, verifierHash: hash(verifier), status: 'pending', expiresAt };
            await database.collection('webLoginChallenges').doc(challengeId).set({ data: challenge });
            return { challengeId, verifier, expiresAt };
        },
        async confirm({ challengeId, userId }) {
            if (!challengeId || !userId)
                throw new Error('Login challenge and account are required.');
            return database.runTransaction(async (transaction) => {
                const ref = transaction.collection('webLoginChallenges').doc(challengeId);
                const challenge = (await ref.get()).data;
                if (!challenge || challenge.expiresAt <= now().toISOString())
                    throw new Error('Login QR has expired.');
                if (challenge.status !== 'pending')
                    throw new Error('Login QR has already been used.');
                await ref.update({ data: { status: 'confirmed', userId } });
                return { status: 'confirmed' };
            });
        },
        async poll({ challengeId, verifier }) {
            if (!challengeId || !verifier)
                throw new Error('Login challenge is invalid.');
            return database.runTransaction(async (transaction) => {
                const ref = transaction.collection('webLoginChallenges').doc(challengeId);
                const challenge = (await ref.get()).data;
                if (!challenge || !equalHash(hash(verifier), challenge.verifierHash))
                    throw new Error('Login challenge is invalid.');
                if (challenge.expiresAt <= now().toISOString())
                    throw new Error('Login QR has expired.');
                if (challenge.status === 'used')
                    throw new Error('Login QR has already been used.');
                if (challenge.status === 'pending')
                    return { status: 'pending' };
                if (!challenge.userId)
                    throw new Error('Confirmed login has no account.');
                const sessionToken = token();
                const session = {
                    id: hash(sessionToken), userId: challenge.userId,
                    expiresAt: new Date(now().getTime() + 8 * 60 * 60_000).toISOString(),
                };
                await transaction.collection('webSessions').doc(session.id).set({ data: session });
                await ref.update({ data: { status: 'used' } });
                return { status: 'confirmed', sessionToken, expiresAt: session.expiresAt };
            });
        },
        async authenticate(sessionToken) {
            if (!sessionToken)
                throw new Error('Web session is required.');
            const session = (await database.collection('webSessions').doc(hash(sessionToken)).get()).data;
            if (!session || session.revokedAt || session.expiresAt <= now().toISOString())
                throw new Error('Web session is invalid or expired.');
            return { userId: session.userId, expiresAt: session.expiresAt };
        },
        async logout(sessionToken) {
            if (!sessionToken)
                return;
            const ref = database.collection('webSessions').doc(hash(sessionToken));
            if ((await ref.get()).data)
                await ref.update({ data: { revokedAt: now().toISOString() } });
        },
    };
}
