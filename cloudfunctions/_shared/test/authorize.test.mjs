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
