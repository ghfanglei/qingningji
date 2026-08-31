import assert from 'node:assert/strict';
import test from 'node:test';

import { createExportCloudFunction } from '../src/cloud-function-entry.ts';
import { createMemoryCloudDatabase } from '../../task/test/support/memory-cloud-database.mjs';

async function seed(database, collection, id, data) {
  await database.collection(collection).doc(id).set({ data: { id, ...data } });
}

const now = () => new Date('2026-09-01T08:00:00Z');

test('uses trusted WeChat context and ignores a forged administrator selection', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'users', 'admin-a', { openId: 'open-admin-a', status: 'active' });
  await seed(database, 'roleGrants', 'grant-a', { userId: 'admin-a', organizationId: 'org-1', role: 'admin', status: 'active', startAt: '2026-08-01', permissionCodes: ['export.manage'] });
  await seed(database, 'memberProfiles', 'member-a', { organizationId: 'org-1', managerId: 'admin-a', name: '林青', memberNo: '20260001', groups: ['秋季成员'] });
  await seed(database, 'memberProfiles', 'member-b', { organizationId: 'org-1', managerId: 'admin-b', name: '其他成员', memberNo: '20260002', groups: ['其他群组'] });
  const initCalls = [];
  const cloud = {
    DYNAMIC_CURRENT_ENV: 'dynamic-current-environment',
    init(options) { initCalls.push(options); },
    database() { return database; },
    getWXContext() { return { OPENID: 'open-admin-a' }; },
  };
  const main = createExportCloudFunction({ cloud, now });

  const result = await main({
    command: 'export.query',
    organizationId: 'org-1',
    managerId: 'admin-b',
    input: { kind: 'members', managerId: 'admin-b' },
  });

  assert.deepEqual(result.rows, [{ name: '林青', memberNo: '20260001', groups: '秋季成员' }]);
  assert.deepEqual(initCalls, [{ env: 'dynamic-current-environment' }]);
});

test('rejects requests without a trusted WeChat identity', async () => {
  const database = createMemoryCloudDatabase();
  const main = createExportCloudFunction({ cloud: { init() {}, database: () => database, getWXContext: () => ({}) }, now });

  await assert.rejects(() => main({ command: 'export.query', input: { kind: 'members' } }), /WeChat identity/i);
});
