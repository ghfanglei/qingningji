import assert from 'node:assert/strict';
import test from 'node:test';

import { createIdentityCommandHandler } from '../src/command-handler.ts';
import { createIdentityService } from '../src/index.ts';

const now = () => new Date('2026-09-01T08:00:00Z');
const grants = [
  { userId: 'admin-a', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: ['member.manage'] },
  { userId: 'admin-b', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: ['member.manage'] },
];

test('derives member review read scope from the authenticated administrator instead of request input', () => {
  const service = createIdentityService({ now });
  const first = service.confirmRosterImport({ organizationId: 'org-1', managerId: 'admin-a', rows: [{ name: '林青', memberNo: '20260001', groups: ['秋季成员'] }], existingRoster: [] });
  service.confirmRosterImport({ organizationId: 'org-1', managerId: 'admin-b', rows: [{ name: '周柠', memberNo: '20260002', groups: ['其他群组'] }], existingRoster: [] });
  service.claimMember({ userId: 'member-a', managerId: 'admin-a', organizationId: 'org-1', name: '林青', memberNo: '20260001', roster: [] });
  const request = service.submitMemberChangeRequest({ organizationId: 'org-1', managerId: 'admin-a', memberProfileId: first.createdMembers[0].id, userId: 'member-a', type: 'profile', changes: { name: '林青柠' }, reason: '姓名有误' });
  service.reviewMemberChangeRequest({ organizationId: 'org-1', managerId: 'admin-a', requestId: request.id, reviewerId: 'admin-a', decision: 'approved' });
  const handler = createIdentityCommandHandler({ service, now });
  const context = { userId: 'admin-a', grants };
  const forgedScope = { organizationId: 'org-1', managerId: 'admin-b' };

  assert.deepEqual(handler.handle({ context, command: 'identity.members', input: forgedScope }).map((member) => member.name), ['林青柠']);
  assert.deepEqual(handler.handle({ context, command: 'identity.groups', input: forgedScope }), [{ name: '秋季成员', memberCount: 1 }]);
  assert.deepEqual(handler.handle({ context, command: 'identity.member-change-requests', input: forgedScope }).map((item) => item.id), [request.id]);
  assert.deepEqual(handler.handle({ context, command: 'identity.member-change-logs', input: forgedScope }).map((item) => item.requestId), [request.id]);
});

test('uses the authenticated administrator as reviewer and rejects a member without management permission', () => {
  const service = createIdentityService({ now });
  const { createdMembers: [member] } = service.confirmRosterImport({ organizationId: 'org-1', managerId: 'admin-a', rows: [{ name: '陈果', memberNo: '20260003' }], existingRoster: [] });
  service.claimMember({ userId: 'member-a', managerId: 'admin-a', organizationId: 'org-1', name: '陈果', memberNo: '20260003', roster: [] });
  const request = service.submitMemberChangeRequest({ organizationId: 'org-1', managerId: 'admin-a', memberProfileId: member.id, userId: 'member-a', type: 'unbind', changes: {}, reason: '账号错误' });
  const handler = createIdentityCommandHandler({ service, now });

  const reviewed = handler.handle({
    context: { userId: 'admin-a', grants },
    command: 'identity.review-member-change-request',
    input: { organizationId: 'org-1', managerId: 'admin-b', reviewerId: 'admin-b', requestId: request.id, decision: 'approved' },
  });

  assert.equal(reviewed.reviewerId, 'admin-a');
  assert.throws(
    () => handler.handle({
      context: { userId: 'member-a', grants: [{ userId: 'member-a', organizationId: 'org-1', role: 'member', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: [] }] },
      command: 'identity.member-change-requests',
      input: { organizationId: 'org-1' },
    }),
    /permission/i,
  );
});
