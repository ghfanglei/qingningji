import assert from 'node:assert/strict';
import test from 'node:test';

import { createOrganizationService } from '../src/index.ts';

const superGrant = {
  userId: 'super-1', organizationId: 'org-1', role: 'super_admin', status: 'active',
  effectiveFrom: '2026-09-01', permissionCodes: [], groupIds: [],
};

test('creates a pending administrator application from a member', () => {
  const service = createOrganizationService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const application = service.applyForManager({ applicantUserId: 'member-1', organizationId: 'org-1', purpose: '组织每周活动' });

  assert.equal(application.status, 'pending');
  assert.equal(application.applicantUserId, 'member-1');
});

test('only a super administrator can approve an application and must set its scope', () => {
  const service = createOrganizationService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const application = service.applyForManager({ applicantUserId: 'member-1', organizationId: 'org-1', purpose: '组织每周活动' });

  const grant = service.reviewManagerApplication({ reviewerUserId: 'super-1', grants: [superGrant], applicationId: application.id, decision: 'approved', groupIds: ['group-1'], permissionCodes: ['attendance.manage'], effectiveTo: '2026-12-31' });
  assert.equal(grant.role, 'admin');
  assert.deepEqual(grant.groupIds, ['group-1']);
  const secondApplication = service.applyForManager({ applicantUserId: 'member-2', organizationId: 'org-1', purpose: '协助组织活动' });
  assert.throws(
    () => service.reviewManagerApplication({ reviewerUserId: 'member-2', grants: [], applicationId: secondApplication.id, decision: 'approved', groupIds: ['group-1'], permissionCodes: ['attendance.manage'], effectiveTo: '2026-12-31' }),
    /organization/i,
  );
});

test('allows a scoped administrator to grant temporary interaction-assist access', () => {
  const service = createOrganizationService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const adminGrant = { ...superGrant, userId: 'admin-1', role: 'admin', permissionCodes: ['interaction.manage'], groupIds: ['group-1'], effectiveTo: '2026-12-31' };
  const grant = service.grantInteractionAssist({ granterUserId: 'admin-1', grants: [adminGrant], organizationId: 'org-1', groupId: 'group-1', recipientUserId: 'member-1', activityId: 'activity-1', expiresAt: '2026-09-01T10:00:00Z' });

  assert.equal(grant.permissionCode, 'interaction.assist');
  assert.equal(grant.recipientUserId, 'member-1');
});
