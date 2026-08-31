import assert from 'node:assert/strict';
import test from 'node:test';

import { tryApiCommand } from '../services/api.ts';

test('falls back cleanly when the cloud command gateway is unavailable', async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response('', { status: 503 });
  try {
    assert.equal(await tryApiCommand('activity.list', {}), undefined);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
