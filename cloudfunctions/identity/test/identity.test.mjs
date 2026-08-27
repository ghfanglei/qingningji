import assert from 'node:assert/strict';
import test from 'node:test';

import { createIdentityService } from '../src/index.ts';

const roster = [
  { id: 'member-1', organizationId: 'org-1', name: '林青', memberNo: '20260001' },
];

test('claims an unclaimed roster record only when name and member number both match', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const claim = service.claimMember({ userId: 'wx-user-1', organizationId: 'org-1', name: '林青', memberNo: '20260001', roster });

  assert.equal(claim.memberProfileId, 'member-1');
  assert.throws(
    () => service.claimMember({ userId: 'wx-user-2', organizationId: 'org-1', name: '林青', memberNo: '20260001', roster }),
    /already claimed/i,
  );
});

test('binds a super administrator token once before its expiry', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z'), tokenGenerator: () => 'one-time-token' });
  service.createSuperAdminBinding({ organizationId: 'org-1', expiresAt: '2026-09-01T08:10:00Z' });

  assert.equal(service.consumeSuperAdminBinding({ token: 'one-time-token', userId: 'wx-super-1' }).role, 'super_admin');
  assert.throws(
    () => service.consumeSuperAdminBinding({ token: 'one-time-token', userId: 'wx-super-2' }),
    /invalid or already used/i,
  );
});

test('keeps a member profile change pending until an administrator reviews it', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const request = service.requestProfileChange({ memberProfileId: 'member-1', userId: 'wx-user-1', changes: { name: '林青柠' } });

  assert.equal(request.status, 'pending');
  assert.equal(request.changes.name, '林青柠');
});

test('previews roster import rows before confirmation and separates duplicates from valid members', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const preview = service.previewRosterImport({
    organizationId: 'org-1',
    rows: [
      { name: ' 林青 ', memberNo: ' 20260001 ' },
      { name: '林青', memberNo: '20260001' },
      { name: '', memberNo: '20260002' },
      { name: '周柠', memberNo: '20260003' },
    ],
    existingRoster: [{ id: 'member-1', organizationId: 'org-1', name: '林青', memberNo: '20260001' }],
  });

  assert.deepEqual(preview.validRows, [{ name: '周柠', memberNo: '20260003', sourceRow: 4 }]);
  assert.equal(preview.conflictRows.length, 2);
  assert.deepEqual(preview.invalidRows, [{ sourceRow: 3, reason: '姓名和成员编号均为必填项。' }]);
});

test('keeps member group relationships time-bound and rejects overlapping memberships', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const first = service.addGroupMembership({ groupId: 'group-1', memberProfileId: 'member-1', startAt: '2026-09-01', endAt: '2026-10-01' });

  assert.equal(first.status, 'active');
  assert.throws(
    () => service.addGroupMembership({ groupId: 'group-1', memberProfileId: 'member-1', startAt: '2026-09-15', endAt: '2026-11-01' }),
    /overlap/i,
  );
  assert.equal(
    service.addGroupMembership({ groupId: 'group-1', memberProfileId: 'member-1', startAt: '2026-10-01', endAt: '2026-12-01' }).id,
    'membership-2',
  );
});

test('confirms only a clean roster preview and prevents a second import from duplicating members', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const firstImport = service.confirmRosterImport({
    organizationId: 'org-1',
    managerId: 'manager-a',
    rows: [{ name: '周柠', memberNo: '20260003' }],
    existingRoster: [],
  });

  assert.deepEqual(firstImport.createdMembers, [{ id: 'member-import-1', organizationId: 'org-1', name: '周柠', memberNo: '20260003', managerId: 'manager-a', groups: [] }]);
  assert.throws(
    () => service.confirmRosterImport({ organizationId: 'org-1', managerId: 'manager-a', rows: [{ name: '周柠', memberNo: '20260003' }], existingRoster: [] }),
    /cannot be confirmed/i,
  );
});

test('allows a member to claim a roster record created by a confirmed import', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  service.confirmRosterImport({
    organizationId: 'org-1',
    rows: [{ name: '周柠', memberNo: '20260003' }],
    existingRoster: [],
  });

  assert.deepEqual(
    service.claimMember({
      userId: 'wx-user-2',
      organizationId: 'org-1',
      name: ' 周柠 ',
      memberNo: ' 20260003 ',
      roster: [],
    }),
    { memberProfileId: 'member-import-1', userId: 'wx-user-2' },
  );
});

test('keeps imported members and groups isolated by administrator workspace', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const first = service.confirmRosterImport({
    organizationId: 'org-1',
    managerId: 'manager-a',
    rows: [{ name: '林青', memberNo: '20260001', groups: ['2026 秋季成员', '项目小组 A', '项目小组 A'] }],
    existingRoster: [],
  });
  const second = service.confirmRosterImport({
    organizationId: 'org-1',
    managerId: 'manager-b',
    rows: [{ name: '林青', memberNo: '20260001', groups: ['2026 秋季成员'] }],
    existingRoster: [],
  });

  assert.deepEqual(first.createdMembers[0].groups, ['2026 秋季成员', '项目小组 A']);
  assert.equal(first.createdMembers[0].managerId, 'manager-a');
  assert.equal(second.createdMembers[0].managerId, 'manager-b');
});

test('does not expose an imported member to another administrator workspace', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  service.confirmRosterImport({
    organizationId: 'org-1',
    managerId: 'manager-a',
    rows: [{ name: '周柠', memberNo: '20260003' }],
    existingRoster: [],
  });

  assert.throws(
    () => service.claimMember({ userId: 'wx-user-2', managerId: 'manager-b', organizationId: 'org-1', name: '周柠', memberNo: '20260003', roster: [] }),
    /not found/i,
  );
});

test('lists only the current administrator members and summarizes imported groups', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  service.confirmRosterImport({
    organizationId: 'org-1',
    managerId: 'manager-a',
    rows: [
      { name: '林青', memberNo: '20260001', groups: ['秋季成员', '项目小组 A'] },
      { name: '周柠', memberNo: '20260002', groups: ['秋季成员'] },
    ],
    existingRoster: [],
  });
  service.confirmRosterImport({
    organizationId: 'org-1',
    managerId: 'manager-b',
    rows: [{ name: '陈果', memberNo: '20260003', groups: ['其他群组'] }],
    existingRoster: [],
  });

  assert.deepEqual(
    service.listManagedMembers({ organizationId: 'org-1', managerId: 'manager-a' }).map((member) => member.name),
    ['林青', '周柠'],
  );
  assert.deepEqual(
    service.listManagedGroups({ organizationId: 'org-1', managerId: 'manager-a' }),
    [{ name: '秋季成员', memberCount: 2 }, { name: '项目小组 A', memberCount: 1 }],
  );
});

test('creates a member correction request only for the claimed member and keeps it in that administrator workspace', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const imported = service.confirmRosterImport({
    organizationId: 'org-1',
    managerId: 'manager-a',
    rows: [{ name: '林青', memberNo: '20260001', groups: ['秋季成员'] }],
    existingRoster: [],
  });
  const member = imported.createdMembers[0];
  service.claimMember({ userId: 'wx-user-1', managerId: 'manager-a', organizationId: 'org-1', name: '林青', memberNo: '20260001', roster: [] });

  const request = service.submitMemberChangeRequest({
    organizationId: 'org-1',
    managerId: 'manager-a',
    memberProfileId: member.id,
    userId: 'wx-user-1',
    type: 'profile',
    changes: { name: '林青柠' },
    reason: '姓名录入有误',
  });

  assert.equal(request.status, 'pending');
  assert.equal(request.before.name, '林青');
  assert.equal(request.changes.name, '林青柠');
  assert.deepEqual(service.listMemberChangeRequests({ organizationId: 'org-1', managerId: 'manager-a' }).map((item) => item.id), [request.id]);
  assert.deepEqual(service.listMemberChangeRequests({ organizationId: 'org-1', managerId: 'manager-b' }), []);
  assert.throws(
    () => service.submitMemberChangeRequest({ organizationId: 'org-1', managerId: 'manager-a', memberProfileId: member.id, userId: 'wx-user-2', type: 'profile', changes: { name: '冒名者' }, reason: '测试' }),
    /claimed member/i,
  );
});

test('allows only the owning administrator to approve a profile correction and records the change', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const { createdMembers: [member] } = service.confirmRosterImport({ organizationId: 'org-1', managerId: 'manager-a', rows: [{ name: '林青', memberNo: '20260001' }], existingRoster: [] });
  service.claimMember({ userId: 'wx-user-1', managerId: 'manager-a', organizationId: 'org-1', name: '林青', memberNo: '20260001', roster: [] });
  const request = service.submitMemberChangeRequest({ organizationId: 'org-1', managerId: 'manager-a', memberProfileId: member.id, userId: 'wx-user-1', type: 'profile', changes: { name: '林青柠' }, reason: '姓名录入有误' });

  assert.throws(
    () => service.reviewMemberChangeRequest({ organizationId: 'org-1', managerId: 'manager-b', requestId: request.id, reviewerId: 'wx-manager-b', decision: 'approved' }),
    /not found/i,
  );
  const reviewed = service.reviewMemberChangeRequest({ organizationId: 'org-1', managerId: 'manager-a', requestId: request.id, reviewerId: 'wx-manager-a', decision: 'approved' });

  assert.equal(reviewed.status, 'approved');
  assert.equal(service.listManagedMembers({ organizationId: 'org-1', managerId: 'manager-a' })[0].name, '林青柠');
  assert.deepEqual(service.listMemberChangeLogs({ organizationId: 'org-1', managerId: 'manager-a' }), [{
    id: 'member-change-log-1',
    organizationId: 'org-1',
    managerId: 'manager-a',
    memberProfileId: member.id,
    requestId: request.id,
    type: 'profile',
    action: 'approved',
    before: { name: '林青', memberNo: '20260001' },
    after: { name: '林青柠', memberNo: '20260001' },
    operatorId: 'wx-manager-a',
    operatedAt: '2026-09-01T08:00:00.000Z',
  }]);
});

test('unbinding requires an approved request before a different member account can claim the record', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const { createdMembers: [member] } = service.confirmRosterImport({ organizationId: 'org-1', managerId: 'manager-a', rows: [{ name: '周柠', memberNo: '20260003' }], existingRoster: [] });
  service.claimMember({ userId: 'wx-wrong-account', managerId: 'manager-a', organizationId: 'org-1', name: '周柠', memberNo: '20260003', roster: [] });
  const request = service.submitMemberChangeRequest({ organizationId: 'org-1', managerId: 'manager-a', memberProfileId: member.id, userId: 'wx-wrong-account', type: 'unbind', changes: {}, reason: '账号绑定错误' });

  assert.throws(
    () => service.claimMember({ userId: 'wx-correct-account', managerId: 'manager-a', organizationId: 'org-1', name: '周柠', memberNo: '20260003', roster: [] }),
    /already claimed/i,
  );
  service.reviewMemberChangeRequest({ organizationId: 'org-1', managerId: 'manager-a', requestId: request.id, reviewerId: 'wx-manager-a', decision: 'approved' });

  assert.deepEqual(
    service.claimMember({ userId: 'wx-correct-account', managerId: 'manager-a', organizationId: 'org-1', name: '周柠', memberNo: '20260003', roster: [] }),
    { memberProfileId: member.id, userId: 'wx-correct-account' },
  );
});

test('records a rejected correction without changing the member record', () => {
  const service = createIdentityService({ now: () => new Date('2026-09-01T08:00:00Z') });
  const { createdMembers: [member] } = service.confirmRosterImport({ organizationId: 'org-1', managerId: 'manager-a', rows: [{ name: '陈果', memberNo: '20260004' }], existingRoster: [] });
  service.claimMember({ userId: 'wx-user-3', managerId: 'manager-a', organizationId: 'org-1', name: '陈果', memberNo: '20260004', roster: [] });
  const request = service.submitMemberChangeRequest({ organizationId: 'org-1', managerId: 'manager-a', memberProfileId: member.id, userId: 'wx-user-3', type: 'profile', changes: { memberNo: '99999999' }, reason: '测试申请' });

  assert.equal(
    service.reviewMemberChangeRequest({ organizationId: 'org-1', managerId: 'manager-a', requestId: request.id, reviewerId: 'wx-manager-a', decision: 'rejected' }).status,
    'rejected',
  );
  assert.equal(service.listManagedMembers({ organizationId: 'org-1', managerId: 'manager-a' })[0].memberNo, '20260004');
  assert.equal(service.listMemberChangeLogs({ organizationId: 'org-1', managerId: 'manager-a' })[0].action, 'rejected');
});
