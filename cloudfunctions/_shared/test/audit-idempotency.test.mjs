import assert from 'node:assert/strict';
import test from 'node:test';

import { createAuditLog, runIdempotent } from '../src/index.ts';

test('records the actor and target for a sensitive change', () => {
  const entry = createAuditLog({ organizationId: 'org-1', actorUserId: 'admin-1', action: 'attendance.corrected', targetType: 'attendanceRecord', targetId: 'record-1', at: '2026-09-01T08:00:00Z' });
  assert.equal(entry.actorUserId, 'admin-1');
  assert.equal(entry.targetId, 'record-1');
});

test('returns the original result when a command key is repeated', () => {
  const store = new Map();
  let calls = 0;
  const first = runIdempotent(store, 'request-1', () => ({ value: ++calls }));
  const repeated = runIdempotent(store, 'request-1', () => ({ value: ++calls }));
  assert.deepEqual(first, { value: 1 });
  assert.deepEqual(repeated, { value: 1 });
});
