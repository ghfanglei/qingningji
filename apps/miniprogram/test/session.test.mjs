import assert from 'node:assert/strict';
import test from 'node:test';

import { getMiniProgramSession } from '../services/session.ts';

test('shows identity claim when the user has no member profile', () => {
  const session = getMiniProgramSession({ organizations: [], selectedOrganizationId: undefined, on: '2026-09-01' });
  assert.equal(session.screen, 'claim');
});

test('uses member mode by default and keeps management hidden without an active grant', () => {
  const session = getMiniProgramSession({ organizations: [{ id: 'org-1', name: '青柠社群', memberProfileId: 'member-1', grants: [{ role: 'admin', status: 'active', effectiveFrom: '2026-08-01', effectiveTo: '2026-08-31' }] }], selectedOrganizationId: 'org-1', on: '2026-09-01' });
  assert.equal(session.mode, 'member');
  assert.equal(session.canEnterManagement, false);
});

test('allows organization switching and exposes management for an active ordinary administrator', () => {
  const session = getMiniProgramSession({ organizations: [{ id: 'org-1', name: '甲组织', memberProfileId: 'member-1', grants: [] }, { id: 'org-2', name: '乙组织', memberProfileId: 'member-2', grants: [{ role: 'admin', status: 'active', effectiveFrom: '2026-09-01', effectiveTo: '2026-12-31' }] }], selectedOrganizationId: 'org-2', on: '2026-09-01' });
  assert.equal(session.organization.name, '乙组织');
  assert.equal(session.canEnterManagement, true);
});
