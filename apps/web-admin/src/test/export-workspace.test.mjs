import assert from 'node:assert/strict';
import test from 'node:test';

import { createExportWorkspaceGateway } from '../services/export-workspace.ts';

test('queries exports without sending a browser-controlled manager scope', async () => {
  const calls = [];
  const gateway = createExportWorkspaceGateway(async (command, input) => {
    calls.push({ command, input });
    return { kind: input.kind, columns: [], rows: [] };
  });

  const result = await gateway.query('submissions');

  assert.deepEqual(calls, [{ command: 'export.query', input: { kind: 'submissions' } }]);
  assert.equal(result.kind, 'submissions');
});
