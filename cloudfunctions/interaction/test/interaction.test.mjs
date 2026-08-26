import assert from 'node:assert/strict';
import test from 'node:test';

import { createInteractionService } from '../src/index.ts';

test('keeps a representative record pending until an administrator confirms it', () => {
  const service = createInteractionService({ now: () => '2026-09-01T09:00:00Z' });
  const record = service.recordByAssistant({ activityId: 'activity-1', memberProfileId: 'member-1', level: 'good', recorderUserId: 'assistant-1' });
  assert.equal(record.status, 'pending_confirmation');
  assert.equal(service.confirm({ recordId: record.id, administratorUserId: 'admin-1' }).status, 'confirmed');
});

test('stores a manager record as confirmed immediately', () => {
  const service = createInteractionService({ now: () => '2026-09-01T09:00:00Z' });
  const record = service.recordDirect({ activityId: 'activity-1', memberProfileId: 'member-1', level: 'excellent', administratorUserId: 'admin-1' });
  assert.equal(record.status, 'confirmed');
  assert.equal(record.confirmedBy, 'admin-1');
});
