import assert from 'node:assert/strict';
import test from 'node:test';

import { getNavigation, resolveRoute } from '../routes.ts';

test('shows an explicit no-permission view when Web management is unavailable', () => {
  assert.equal(resolveRoute({ hasWebAccess: false, role: 'member', permissions: [] }, '/today'), 'no-access');
});

test('filters ordinary administrator navigation to granted modules', () => {
  const navigation = getNavigation({ hasWebAccess: true, role: 'admin', permissions: ['attendance.manage', 'member.manage'] });
  assert.deepEqual(navigation.map((item) => item.id), ['today', 'activities', 'members']);
});

test('reserves organization settings for the super administrator', () => {
  assert.equal(resolveRoute({ hasWebAccess: true, role: 'admin', permissions: ['member.manage'] }, '/settings'), 'no-access');
  assert.equal(resolveRoute({ hasWebAccess: true, role: 'super_admin', permissions: [] }, '/settings'), 'settings');
});
