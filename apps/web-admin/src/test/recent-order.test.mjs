import assert from 'node:assert/strict';
import test from 'node:test';

import { newestFirst } from '../recent-order.ts';

test('new records precede older records even when their deadlines are earlier', () => {
  const records = [
    { id: 'old', createdAt: '2026-10-01T10:00:00Z', dueAt: '2026-12-01T10:00:00Z' },
    { id: 'new', createdAt: '2026-10-08T10:00:00Z', dueAt: '2026-10-09T10:00:00Z' },
  ];
  assert.deepEqual(newestFirst(records, (item) => item.createdAt, (item) => item.dueAt).map((item) => item.id), ['new', 'old']);
  assert.deepEqual(records.map((item) => item.id), ['old', 'new']);
});

test('legacy records use the fallback date and undated records keep their order at the end', () => {
  const records = [
    { id: 'undated-a' },
    { id: 'legacy', dueAt: '2026-10-05T10:00:00Z' },
    { id: 'new', createdAt: '2026-10-08T10:00:00Z' },
    { id: 'undated-b' },
  ];
  assert.deepEqual(newestFirst(records, (item) => item.createdAt, (item) => item.dueAt).map((item) => item.id), ['new', 'legacy', 'undated-a', 'undated-b']);
});
