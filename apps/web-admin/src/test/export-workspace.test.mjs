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

test('queries attendance for one selected activity only', async () => {
  const calls = [];
  const gateway = createExportWorkspaceGateway(async (command, input) => {
    calls.push({ command, input });
    return { kind: input.kind, columns: [], rows: [] };
  });

  await gateway.query('attendance', { activityId: 'activity-1', managerId: 'admin-b' });

  assert.deepEqual(calls, [{ command: 'export.query', input: { kind: 'attendance', activityId: 'activity-1' } }]);
});
