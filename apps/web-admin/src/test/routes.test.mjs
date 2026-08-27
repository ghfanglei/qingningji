import assert from 'node:assert/strict';
import test from 'node:test';

import { getNavigation, resolveRoute } from '../routes.ts';

test('shows an explicit no-permission view when Web management is unavailable', () => {
  assert.equal(resolveRoute({ hasWebAccess: false, role: 'member', permissions: [] }, '/today'), 'no-access');
});

test('filters ordinary administrator navigation to granted modules', () => {
  const navigation = getNavigation({ hasWebAccess: true, role: 'admin', permissions: ['attendance.manage', 'member.manage'] });
  assert.deepEqual(navigation.map((item) => item.id), ['today', 'activities', 'members']);
  assert.deepEqual(navigation.map((item) => item.label), ['我的工作台', '我的活动', '我的成员与群组']);
});

test('reserves organization settings for the super administrator', () => {
  assert.equal(resolveRoute({ hasWebAccess: true, role: 'admin', permissions: ['member.manage'] }, '/settings'), 'no-access');
  assert.equal(resolveRoute({ hasWebAccess: true, role: 'super_admin', permissions: [] }, '/settings'), 'settings');
});

test('accepts a registered future module without changing the navigation resolver', () => {
  const modules = [{ id: 'extensions', label: '功能扩展', path: '/extensions', permission: 'extension.manage' }];
  const context = { hasWebAccess: true, role: 'admin', permissions: ['extension.manage'] };
  assert.deepEqual(getNavigation(context, modules).map((item) => item.id), ['extensions']);
  assert.equal(resolveRoute(context, '/extensions', modules), 'extensions');
});
