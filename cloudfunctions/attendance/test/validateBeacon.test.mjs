import assert from 'node:assert/strict';
import test from 'node:test';

import { validateBeacon } from '../src/validateBeacon.ts';

const session = { organizationId: 'org-1', venueId: 'venue-1', expiresAt: '2026-09-01T10:00:00Z' };
const binding = { organizationId: 'org-1', venueId: 'venue-1', uuid: 'UUID-A', major: 100, minor: 1, status: 'active' };

test('accepts the active device bound to the session venue', () => {
  assert.equal(validateBeacon({ session, detected: { uuid: 'UUID-A', major: 100, minor: 1 }, bindings: [binding], now: '2026-09-01T09:00:00Z' }).valid, true);
});

test('rejects a UUID-only match and a wrong major or minor', () => {
  assert.equal(validateBeacon({ session, detected: { uuid: 'UUID-A', major: 0, minor: 0 }, bindings: [binding], now: '2026-09-01T09:00:00Z' }).valid, false);
});

test('rejects an expired session and a cross-organization binding', () => {
  assert.equal(validateBeacon({ session, detected: { uuid: 'UUID-A', major: 100, minor: 1 }, bindings: [binding], now: '2026-09-01T10:01:00Z' }).valid, false);
  assert.equal(validateBeacon({ session, detected: { uuid: 'UUID-A', major: 100, minor: 1 }, bindings: [{ ...binding, organizationId: 'org-2' }], now: '2026-09-01T09:00:00Z' }).valid, false);
});
