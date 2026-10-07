import assert from 'node:assert/strict';
import test from 'node:test';

import { createCloudBaseTaskContextResolver } from '../src/cloudbase-context-resolver.ts';
import { createMemoryCloudDatabase } from './support/memory-cloud-database.mjs';

async function seed(database, collection, id, data) {
  await database.collection(collection).doc(id).set({ data: { id, ...data } });
}

const now = () => new Date('2026-09-01T08:00:00Z');

test('resolves an active administrator from a trusted WeChat openId', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'users', 'user-admin', { openId: 'open-admin', status: 'active' });
  await seed(database, 'roleGrants', 'grant-admin', { userId: 'user-admin', organizationId: 'org-1', role: 'admin', status: 'active', startAt: '2026-08-01', endAt: '2026-12-31', moduleCodes: ['task.manage'] });
  const resolveContext = createCloudBaseTaskContextResolver({ database, now });

  const context = await resolveContext('open-admin', {});

  assert.deepEqual(context, {
    kind: 'manager', userId: 'user-admin', organizationId: 'org-1', grants: [{ userId: 'user-admin', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-08-01', effectiveTo: '2026-12-31', permissionCodes: ['task.manage'] }],
  });
});

test('accepts the documented wechatIdentity field during account migration', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'users', 'user-admin', { wechatIdentity: 'open-admin', status: 'active' });
  await seed(database, 'roleGrants', 'grant-admin', { userId: 'user-admin', organizationId: 'org-1', role: 'admin', status: 'active', startAt: '2026-08-01', moduleCodes: ['task.manage'] });
  const resolveContext = createCloudBaseTaskContextResolver({ database, now });

  assert.equal((await resolveContext('open-admin', {}))?.userId, 'user-admin');
});

test('resolves a unique claimed member profile and rejects an expired grant', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'users', 'user-member', { openId: 'open-member', status: 'active' });
  await seed(database, 'memberProfiles', 'profile-a', { userId: 'user-member', organizationId: 'org-1', managerId: 'manager-a', name: '林青', memberNo: '20260001' });
  await seed(database, 'roleGrants', 'grant-member', { userId: 'user-member', organizationId: 'org-1', role: 'member', status: 'active', effectiveFrom: '2026-08-01', effectiveTo: '2026-12-31', permissionCodes: [] });
  const resolveContext = createCloudBaseTaskContextResolver({ database, now });

  assert.deepEqual(await resolveContext('open-member', {}), {
    kind: 'member', userId: 'user-member', organizationId: 'org-1', memberProfileId: 'profile-a', grants: [{ userId: 'user-member', organizationId: 'org-1', role: 'member', status: 'active', effectiveFrom: '2026-08-01', effectiveTo: '2026-12-31', permissionCodes: [] }],
  });

  const expiredDatabase = createMemoryCloudDatabase();
  await seed(expiredDatabase, 'users', 'user-expired', { openId: 'open-expired', status: 'active' });
  await seed(expiredDatabase, 'memberProfiles', 'profile-expired', { userId: 'user-expired', organizationId: 'org-1', managerId: 'manager-a' });
  await seed(expiredDatabase, 'roleGrants', 'grant-expired', { userId: 'user-expired', organizationId: 'org-1', role: 'member', status: 'active', startAt: '2026-01-01', endAt: '2026-08-31', permissionCodes: [] });
  assert.equal(await createCloudBaseTaskContextResolver({ database: expiredDatabase, now })('open-expired', {}), undefined);
});

test('requires and verifies the administrator workspace when a member has duplicate profiles', async () => {
  const database = createMemoryCloudDatabase();
  await seed(database, 'users', 'user-member', { openId: 'open-member', status: 'active' });
  await seed(database, 'memberProfiles', 'profile-a', { userId: 'user-member', organizationId: 'org-1', managerId: 'manager-a', memberNo: '20260001' });
  await seed(database, 'memberProfiles', 'profile-b', { userId: 'user-member', organizationId: 'org-1', managerId: 'manager-b', memberNo: '20260001' });
  await seed(database, 'roleGrants', 'grant-member', { userId: 'user-member', organizationId: 'org-1', role: 'member', status: 'active', startAt: '2026-08-01', permissionCodes: [] });
  const resolveContext = createCloudBaseTaskContextResolver({ database, now });

  await assert.rejects(() => resolveContext('open-member', { organizationId: 'org-1' }), /workspace selection is required/i);
  assert.equal((await resolveContext('open-member', { organizationId: 'org-1', managerId: 'manager-b' }))?.memberProfileId, 'profile-b');
  assert.equal(await resolveContext('open-member', { organizationId: 'org-1', managerId: 'manager-c' }), undefined);
});
