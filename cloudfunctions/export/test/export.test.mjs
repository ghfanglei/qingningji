import assert from 'node:assert/strict';
import test from 'node:test';

import { createExportService } from '../src/index.ts';

test('contracts an export to the manager authorized groups', () => {
  const service = createExportService({ now: () => '2026-09-01T09:00:00Z' });
  const exportJob = service.create({ requestedGroupIds: ['group-1', 'group-2'], authorizedGroupIds: ['group-1'], kind: 'task_summary' });
  assert.deepEqual(exportJob.groupIds, ['group-1']);
});

test('rejects download after the temporary export expires', () => {
  const service = createExportService({ now: () => '2026-09-01T11:00:00Z' });
  service.complete({ id: 'export-1', expiresAt: '2026-09-01T10:00:00Z' });
  assert.throws(() => service.download({ id: 'export-1' }), /expired/i);
});
