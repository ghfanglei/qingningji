import assert from 'node:assert/strict';
import test from 'node:test';

import { createWebLoginService } from '../src/web-login.ts';

function memoryDatabase() {
  const tables = new Map();
  const collection = (name) => {
    const table = tables.get(name) ?? new Map();
    tables.set(name, table);
    return {
      doc(id) { return {
        async get() { return { data: table.get(id) }; },
        async set({ data }) { table.set(id, { ...data }); },
        async update({ data }) { table.set(id, { ...table.get(id), ...data }); },
      }; },
    };
  };
  const database = { collection, async runTransaction(work) { return work(database); } };
  return database;
}

test('web login requires the browser verifier and consumes confirmation once', async () => {
  const service = createWebLoginService({ database: memoryDatabase(), now: () => new Date('2026-10-04T00:00:00Z') });
  const challenge = await service.start();
  assert.match(challenge.challengeId, /^[A-Za-z0-9_-]{22}$/);
  await assert.rejects(() => service.poll({ challengeId: challenge.challengeId, verifier: 'wrong' }), /invalid/i);
  assert.deepEqual(await service.poll(challenge), { status: 'pending' });
  await service.confirm({ challengeId: challenge.challengeId, userId: 'manager-1' });
  const completed = await service.poll(challenge);
  assert.equal(completed.status, 'confirmed');
  assert.equal(typeof completed.sessionToken, 'string');
  await assert.rejects(() => service.poll(challenge), /used/i);
  assert.equal((await service.authenticate(completed.sessionToken)).userId, 'manager-1');
});

test('web login rejects expired QR and expired browser session', async () => {
  let current = new Date('2026-10-04T00:00:00Z');
  const service = createWebLoginService({ database: memoryDatabase(), now: () => current });
  const challenge = await service.start();
  current = new Date('2026-10-04T00:06:00Z');
  await assert.rejects(() => service.confirm({ challengeId: challenge.challengeId, userId: 'manager-1' }), /expired/i);
  await assert.rejects(() => service.poll(challenge), /expired/i);
});
