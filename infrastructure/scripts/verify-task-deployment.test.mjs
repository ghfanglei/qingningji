import assert from 'node:assert/strict';
import test from 'node:test';

import { validateTaskDeployment } from './verify-task-deployment.mjs';

test('validates the complete local task deployment contract', async () => {
  const report = await validateTaskDeployment(new URL('../../', import.meta.url));

  assert.deepEqual(report, {
    environmentId: 'cloud1-d9gk91ogm6d9095ed',
    functionName: 'task',
    runtime: 'Nodejs20.19',
    handler: 'index.main',
    collectionCount: 6,
    indexCount: 10,
    clientWritesDenied: true,
    packageReady: true,
  });
});
