import assert from 'node:assert/strict';
import test from 'node:test';

import { createPersistentMemberService } from '../src/persistent-member-service.ts';
import { createInMemoryIdentityRepository } from '../src/repository.ts';

test('manager unbinds only their roster record and keeps the shared WeChat identity elsewhere', async () => {
  const repository = createInMemoryIdentityRepository();
  let nextId = 0;
  const service = createPersistentMemberService({ repository, idGenerator: () => `record-${++nextId}` });
  const scopeA = { organizationId: 'org-1', managerId: 'manager-a' };
  const scopeB = { organizationId: 'org-1', managerId: 'manager-b' };
  const [a] = (await service.importRoster({ scope: scopeA, rows: [{ name: '林青', memberNo: 'S001' }] })).createdMembers;
  const [b] = (await service.importRoster({ scope: scopeB, rows: [{ name: '林青', memberNo: 'S001' }] })).createdMembers;
  await repository.claimMember({ ...scopeA, memberId: a.id, userId: 'wechat-user' });
  await repository.claimMember({ ...scopeB, memberId: b.id, userId: 'wechat-user' });

  await assert.rejects(() => service.unbindMember({ scope: scopeB, memberId: a.id }), /not found/i);
  assert.deepEqual(await service.unbindMember({ scope: scopeA, memberId: a.id }), { memberId: a.id, status: 'unbound' });
  assert.equal((await service.listMembers(scopeA))[0].userId, undefined);
  assert.equal((await service.listMembers(scopeB))[0].userId, 'wechat-user');
  assert.equal((await service.listMembers(scopeA))[0].memberNo, 'S001');
  await assert.rejects(() => service.unbindMember({ scope: scopeA, memberId: a.id }), /not bound/i);
  assert.equal((await service.listMemberChangeLogs(scopeA)).at(-1).type, 'unbind');
});

test('archived members remain available for review and can be restored without losing groups', async () => {
  const service = createPersistentMemberService({ repository: createInMemoryIdentityRepository(), idGenerator: (() => { let id = 0; return () => `person-${++id}`; })() });
  const scope = { organizationId: 'org-1', managerId: 'manager-1' };
  const { createdMembers: [person] } = await service.importRoster({ scope, rows: [{ name: '甲', memberNo: '1', groups: ['班级 A'] }] });
  await service.archiveMember({ scope, memberId: person.id });
  assert.deepEqual(await service.listMembers(scope), []);
  assert.deepEqual((await service.listArchivedMembers(scope)).map((member) => member.id), [person.id]);
  await service.restoreMember({ scope, memberId: person.id });
  assert.deepEqual((await service.listMembers(scope))[0].groups, ['班级 A']);
  assert.deepEqual(await service.listArchivedMembers(scope), []);
});

test('restore rejects an archived number already used by an active person', async () => {
  const service = createPersistentMemberService({ repository: createInMemoryIdentityRepository(), idGenerator: (() => { let id = 0; return () => `person-${++id}`; })() });
  const scope = { organizationId: 'org-1', managerId: 'manager-1' };
  const { createdMembers: [person] } = await service.importRoster({ scope, rows: [{ name: '甲', memberNo: '1' }] });
  await service.archiveMember({ scope, memberId: person.id });
  await service.importRoster({ scope, rows: [{ name: '乙', memberNo: '1' }] });
  await assert.rejects(() => service.restoreMember({ scope, memberId: person.id }), /编号.*占用/);
});

test('deleting a group removes only that membership and keeps people in the roster', async () => {
  const service = createPersistentMemberService({ repository: createInMemoryIdentityRepository(), idGenerator: (() => { let id = 0; return () => `person-${++id}`; })() });
  const scope = { organizationId: 'org-1', managerId: 'manager-1' };
  await service.importRoster({ scope, rows: [
    { name: '甲', memberNo: '1', groups: ['班级 A', '项目组'] },
    { name: '乙', memberNo: '2', groups: ['班级 A'] },
  ] });
  assert.deepEqual(await service.deleteGroup({ scope, groupName: '班级 A' }), { groupName: '班级 A', affectedMembers: 2 });
  assert.deepEqual((await service.listMembers(scope)).map((member) => member.groups), [['项目组'], []]);
  assert.deepEqual(await service.listGroups(scope), [{ name: '项目组', memberCount: 1 }]);
});

test('imports students and employees without changing their shared member identity rules', async () => {
  const service = createPersistentMemberService({ repository: createInMemoryIdentityRepository(), idGenerator: (() => { let id = 0; return () => `person-${++id}`; })() });
  const scope = { organizationId: 'org-1', managerId: 'manager-1' };
  const result = await service.importRoster({ scope, rows: [
    { name: '学生甲', memberNo: 'S001', personType: 'student' },
    { name: '员工乙', memberNo: 'E001', personType: 'employee' },
  ] });
  assert.deepEqual(result.createdMembers.map((member) => member.personType), ['student', 'employee']);
  await assert.rejects(() => service.importRoster({ scope, rows: [{ name: '其他', memberNo: 'X001', personType: 'manager' }] }), /person type/i);
});

test('updates and archives only the administrator\'s own person record', async () => {
  const repository = createInMemoryIdentityRepository();
  const service = createPersistentMemberService({ repository, idGenerator: (() => { let id = 0; return () => `person-${++id}`; })() });
  const scope = { organizationId: 'org-1', managerId: 'manager-1' };
  const { createdMembers: [person] } = await service.importRoster({ scope, rows: [{ name: '学生甲', memberNo: 'S001', personType: 'student' }] });
  await assert.rejects(() => service.updateMember({ scope: { organizationId: 'org-1', managerId: 'manager-2' }, memberId: person.id, changes: { personType: 'employee' } }), /not found/i);
  const updated = await service.updateMember({ scope, memberId: person.id, changes: { name: '员工甲', memberNo: 'E001', personType: 'employee', groups: ['教职工'] } });
  assert.deepEqual({ name: updated.name, memberNo: updated.memberNo, personType: updated.personType, groups: updated.groups }, { name: '员工甲', memberNo: 'E001', personType: 'employee', groups: ['教职工'] });
  await service.archiveMember({ scope, memberId: person.id });
  assert.deepEqual(await service.listMembers(scope), []);
});

test('imports members into the current administrator workspace and summarizes their groups', async () => {
  const repository = createInMemoryIdentityRepository();
  let nextId = 1;
  const service = createPersistentMemberService({ repository, idGenerator: () => `member-${nextId++}` });

  const imported = await service.importRoster({
    scope: { organizationId: 'org-1', managerId: 'manager-a' },
    rows: [
      { name: ' 林青 ', memberNo: ' 20260001 ', groups: ['秋季成员', '项目小组 A', '项目小组 A'] },
      { name: '周柠', memberNo: '20260002', groups: ['秋季成员'] },
    ],
  });
  await service.importRoster({ scope: { organizationId: 'org-1', managerId: 'manager-b' }, rows: [{ name: '林青', memberNo: '20260001', groups: ['其他群组'] }] });

  assert.deepEqual(imported.createdMembers.map((member) => ({ name: member.name, groups: member.groups })), [
    { name: '林青', groups: ['秋季成员', '项目小组 A'] },
    { name: '周柠', groups: ['秋季成员'] },
  ]);
  assert.deepEqual((await service.listMembers({ organizationId: 'org-1', managerId: 'manager-a' })).map((member) => member.name), ['林青', '周柠']);
  assert.deepEqual(await service.listGroups({ organizationId: 'org-1', managerId: 'manager-a' }), [
    { name: '秋季成员', memberCount: 2 },
    { name: '项目小组 A', memberCount: 1 },
  ]);
  const retry = await service.importRoster({ scope: { organizationId: 'org-1', managerId: 'manager-a' }, rows: [{ name: '林青', memberNo: '20260001' }] });
  assert.equal(retry.createdMembers.length, 0);
  assert.equal(retry.skippedCount, 1);
  await assert.rejects(
    () => service.importRoster({ scope: { organizationId: 'org-1', managerId: 'manager-a' }, rows: [{ name: '其他姓名', memberNo: '20260001' }] }),
    /其他姓名/,
  );
});

test('claims a member only in the administrator workspace that owns the roster', async () => {
  const repository = createInMemoryIdentityRepository();
  let nextId = 1;
  const service = createPersistentMemberService({ repository, idGenerator: () => `member-${nextId++}` });
  const scope = { organizationId: 'org-1', managerId: 'manager-a' };

  await service.importRoster({ scope, rows: [{ name: '林青', memberNo: '20260001' }] });

  await assert.rejects(
    () => service.claimMember({ scope: { organizationId: 'org-1', managerId: 'manager-b' }, userId: 'user-1', name: '林青', memberNo: '20260001' }),
    /not found/i,
  );
  assert.deepEqual(
    await service.claimMember({ scope, userId: 'user-1', name: ' 林青 ', memberNo: ' 20260001 ' }),
    { memberProfileId: 'member-1', userId: 'user-1' },
  );
  await assert.rejects(
    () => service.claimMember({ scope, userId: 'user-2', name: '林青', memberNo: '20260001' }),
    /already claimed/i,
  );
});

test('accepts a correction request only from the member who claimed the roster record', async () => {
  const repository = createInMemoryIdentityRepository();
  let nextId = 1;
  const service = createPersistentMemberService({
    repository,
    idGenerator: () => `record-${nextId++}`,
    now: () => new Date('2026-09-01T08:00:00Z'),
  });
  const scope = { organizationId: 'org-1', managerId: 'manager-a' };

  await service.importRoster({ scope, rows: [{ name: '林青', memberNo: '20260001' }] });
  const { memberProfileId } = await service.claimMember({ scope, userId: 'user-1', name: '林青', memberNo: '20260001' });

  await assert.rejects(
    () => service.submitMemberChangeRequest({ scope, memberProfileId, userId: 'user-2', type: 'profile', changes: { name: '冒名者' }, reason: '测试' }),
    /claimed member/i,
  );
  const request = await service.submitMemberChangeRequest({
    scope,
    memberProfileId,
    userId: 'user-1',
    type: 'profile',
    changes: { name: ' 林青柠 ' },
    reason: ' 姓名录入有误 ',
  });

  assert.deepEqual(
    { status: request.status, before: request.before, changes: request.changes, reason: request.reason, requestedAt: request.requestedAt },
    { status: 'pending', before: { name: '林青', memberNo: '20260001' }, changes: { name: '林青柠' }, reason: '姓名录入有误', requestedAt: '2026-09-01T08:00:00.000Z' },
  );
  assert.deepEqual((await service.listMemberChangeRequests(scope)).map((item) => item.id), [request.id]);
  assert.deepEqual(await service.listMemberChangeRequests({ organizationId: 'org-1', managerId: 'manager-b' }), []);
});

test('reviews a profile correction and an unbind request as atomic member changes', async () => {
  const repository = createInMemoryIdentityRepository();
  let nextId = 1;
  const service = createPersistentMemberService({
    repository,
    idGenerator: () => `record-${nextId++}`,
    now: () => new Date('2026-09-01T08:00:00Z'),
  });
  const scope = { organizationId: 'org-1', managerId: 'manager-a' };

  await service.importRoster({ scope, rows: [{ name: '林青', memberNo: '20260001' }, { name: '周柠', memberNo: '20260002' }] });
  const linQing = await service.claimMember({ scope, userId: 'user-1', name: '林青', memberNo: '20260001' });
  const zhouNing = await service.claimMember({ scope, userId: 'wrong-account', name: '周柠', memberNo: '20260002' });
  const profileRequest = await service.submitMemberChangeRequest({
    scope,
    memberProfileId: linQing.memberProfileId,
    userId: 'user-1',
    type: 'profile',
    changes: { name: '林青柠' },
    reason: '姓名录入有误',
  });
  const unbindRequest = await service.submitMemberChangeRequest({
    scope,
    memberProfileId: zhouNing.memberProfileId,
    userId: 'wrong-account',
    type: 'unbind',
    changes: {},
    reason: '账号绑定错误',
  });

  assert.equal((await service.reviewMemberChangeRequest({ scope, requestId: profileRequest.id, reviewerId: 'manager-user', decision: 'approved' })).status, 'approved');
  assert.equal((await service.listMembers(scope)).find((member) => member.id === linQing.memberProfileId)?.name, '林青柠');
  assert.deepEqual(
    (await service.listMemberChangeLogs(scope)).map((log) => ({ requestId: log.requestId, action: log.action, operatorId: log.operatorId })),
    [{ requestId: profileRequest.id, action: 'approved', operatorId: 'manager-user' }],
  );
  await assert.rejects(
    () => service.reviewMemberChangeRequest({ scope, requestId: profileRequest.id, reviewerId: 'manager-user', decision: 'approved' }),
    /already been reviewed/i,
  );

  await service.reviewMemberChangeRequest({ scope, requestId: unbindRequest.id, reviewerId: 'manager-user', decision: 'approved' });
  assert.equal((await service.listMembers(scope)).find((member) => member.id === zhouNing.memberProfileId)?.userId, undefined);
  assert.deepEqual(
    await service.claimMember({ scope, userId: 'correct-account', name: '周柠', memberNo: '20260002' }),
    { memberProfileId: zhouNing.memberProfileId, userId: 'correct-account' },
  );
});
