import assert from 'node:assert/strict';
import test from 'node:test';

import { createParticipantValidator } from '../src/participant-validator.ts';
import { createMemoryCloudDatabase } from './support/memory-cloud-database.mjs';

test('accepts imported members without status in the current manager roster', async () => {
  const database = createMemoryCloudDatabase();
  const scope = { organizationId: 'org-a', managerId: 'manager-a' };
  for (const [id, extra] of [
    ['imported', {}],
    ['active', { status: 'active' }],
    ['archived', { status: 'archived' }],
    ['other-manager', { managerId: 'manager-b' }],
    ['other-org', { organizationId: 'org-b' }],
  ]) await database.collection('memberProfiles').doc(id).set({ data: { id, ...scope, ...extra } });

  const validate = createParticipantValidator(database);
  await assert.doesNotReject(() => validate(scope, ['imported', 'active']));
  for (const id of ['archived', 'other-manager', 'other-org']) {
    await assert.rejects(() => validate(scope, [id]), /有效名册/);
  }
});
