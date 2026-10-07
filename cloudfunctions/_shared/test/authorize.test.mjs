import assert from 'node:assert/strict';
import test from 'node:test';

import { authorize } from '../src/authorize.ts';

const activeAdmin = {
  userId: 'admin-1',
  organizationId: 'org-1',
  role: 'admin',
  status: 'active',
  effectiveFrom: '2026-09-01',
  effectiveTo: '2026-09-30',
  permissionCodes: ['attendance.manage'],
  groupIds: ['group-1'],
};

test('rejects a request whose grant belongs to another organization', () => {
  assert.throws(
    () => authorize({ userId: 'admin-1', organizationId: 'org-2', on: '2026-09-10', requiredPermission: 'attendance.manage', targetGroupId: 'group-1', grants: [activeAdmin] }),
    /organization/i,
  );
});

test('rejects an expired ordinary administrator grant', () => {
  assert.throws(
    () => authorize({ userId: 'admin-1', organizationId: 'org-1', on: '2026-10-01', requiredPermission: 'attendance.manage', targetGroupId: 'group-1', grants: [activeAdmin] }),
    /active authorization/i,
  );
});

test('rejects a target group outside an administrator scope', () => {
  assert.throws(
    () => authorize({ userId: 'admin-1', organizationId: 'org-1', on: '2026-09-10', requiredPermission: 'attendance.manage', targetGroupId: 'group-2', grants: [activeAdmin] }),
    /group scope/i,
  );
});

test('uses the administrator grant when a claimed member also has an approved administrator grant', () => {
  const member = { userId: 'admin-1', organizationId: 'org-1', role: 'member', status: 'active', effectiveFrom: '2026-09-01', permissionCodes: [] };
  const administrator = { ...activeAdmin, effectiveTo: undefined, permissionCodes: ['member.manage', 'task.manage'] };
  for (const grants of [[member, administrator], [administrator, member]]) {
    const selected = authorize({ userId: 'admin-1', organizationId: 'org-1', on: '2026-10-06', requiredPermission: 'member.manage', grants });
    assert.equal(selected.role, 'admin');
  }
});

test('does not combine permissions and group scope from different grants', () => {
  const grants = [
    { ...activeAdmin, effectiveTo: undefined, permissionCodes: ['member.manage'], groupIds: ['group-1'] },
    { ...activeAdmin, effectiveTo: undefined, permissionCodes: [], groupIds: ['group-2'] },
  ];
  assert.throws(() => authorize({ userId: 'admin-1', organizationId: 'org-1', on: '2026-10-06', requiredPermission: 'member.manage', targetGroupId: 'group-2', grants }), /group scope/i);
});
