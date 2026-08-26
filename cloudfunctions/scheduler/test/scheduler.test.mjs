import assert from 'node:assert/strict';
import test from 'node:test';

import { closeExpiredSessions } from '../src/index.ts';

test('closes only attendance sessions that have passed their end time', () => {
  const sessions = [
    { id: 'session-1', endsAt: '2026-09-01T09:00:00Z', status: 'open' },
    { id: 'session-2', endsAt: '2026-09-01T11:00:00Z', status: 'open' },
  ];
  assert.deepEqual(closeExpiredSessions(sessions, '2026-09-01T10:00:00Z').map((item) => item.id), ['session-1']);
});
