import assert from 'node:assert/strict';
import test from 'node:test';

import { createPersistentIdentityCommandHandler } from '../src/persistent-command-handler.ts';
import { createPersistentMemberService } from '../src/persistent-member-service.ts';
import { createInMemoryIdentityRepository } from '../src/repository.ts';

const now = () => new Date('2026-09-01T08:00:00Z');
const grants = [
  { userId: 'admin-a', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: ['member.manage'] },
  { userId: 'admin-b', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: ['member.manage'] },
];

test('person update and archive commands use the authenticated manager scope', async () => {
  const repository = createInMemoryIdentityRepository();
  const service = createPersistentMemberService({ repository, idGenerator: () => 'person-1', now });
  const handler = createPersistentIdentityCommandHandler({ service, now });
  const scope = { organizationId: 'org-1', managerId: 'admin-a' };
  await service.importRoster({ scope, rows: [{ name: '学生甲', memberNo: 'S001', personType: 'student' }] });
  const context = { userId: 'admin-a', grants };
  const updated = await handler.handle({ context, command: 'identity.update-member', input: { organizationId: 'org-1', managerId: 'admin-b', memberId: 'person-1', changes: { personType: 'employee' } } });
  assert.equal(updated.personType, 'employee');
  await handler.handle({ context, command: 'identity.archive-member', input: { organizationId: 'org-1', memberId: 'person-1' } });
  assert.deepEqual(await service.listMembers(scope), []);
});

test('unbind command cannot change another manager roster record', async () => {
  const repository = createInMemoryIdentityRepository();
  let nextId = 0;
  const service = createPersistentMemberService({ repository, idGenerator: () => `record-${++nextId}`, now });
  const handler = createPersistentIdentityCommandHandler({ service, now });
  const scopeA = { organizationId: 'org-1', managerId: 'admin-a' };
  const scopeB = { organizationId: 'org-1', managerId: 'admin-b' };
  const [a] = (await service.importRoster({ scope: scopeA, rows: [{ name: '林青', memberNo: 'S001' }] })).createdMembers;
  const [b] = (await service.importRoster({ scope: scopeB, rows: [{ name: '林青', memberNo: 'S001' }] })).createdMembers;
  await repository.claimMember({ ...scopeA, memberId: a.id, userId: 'wechat-user' });
  await repository.claimMember({ ...scopeB, memberId: b.id, userId: 'wechat-user' });
  await assert.rejects(() => handler.handle({ context: { userId: 'admin-a', grants }, command: 'identity.unbind-member', input: { ...scopeB, memberId: b.id } }), /not found/i);
  await handler.handle({ context: { userId: 'admin-a', grants }, command: 'identity.unbind-member', input: { ...scopeB, memberId: a.id } });
  assert.equal((await service.listMembers(scopeA))[0].userId, undefined);
  assert.equal((await service.listMembers(scopeB))[0].userId, 'wechat-user');
});

test('derives asynchronous member read scope from the authenticated administrator', async () => {
  const repository = createInMemoryIdentityRepository();
  let nextId = 1;
  const service = createPersistentMemberService({ repository, idGenerator: () => `record-${nextId++}`, now });
  const scopeA = { organizationId: 'org-1', managerId: 'admin-a' };

  await service.importRoster({ scope: scopeA, rows: [{ name: '林青', memberNo: '20260001', groups: ['秋季成员'] }] });
  await service.importRoster({ scope: { organizationId: 'org-1', managerId: 'admin-b' }, rows: [{ name: '周柠', memberNo: '20260002', groups: ['其他群组'] }] });
  const claimed = await service.claimMember({ scope: scopeA, userId: 'member-a', name: '林青', memberNo: '20260001' });
  const request = await service.submitMemberChangeRequest({ scope: scopeA, memberProfileId: claimed.memberProfileId, userId: 'member-a', type: 'profile', changes: { name: '林青柠' }, reason: '姓名有误' });
  const handler = createPersistentIdentityCommandHandler({ service, now });
  const context = { userId: 'admin-a', grants };
  const forgedScope = { organizationId: 'org-1', managerId: 'admin-b' };

  assert.deepEqual((await handler.handle({ context, command: 'identity.members', input: forgedScope })).map((member) => member.name), ['林青']);
  assert.deepEqual(await handler.handle({ context, command: 'identity.groups', input: forgedScope }), [{ name: '秋季成员', memberCount: 1 }]);
  assert.deepEqual((await handler.handle({ context, command: 'identity.member-change-requests', input: forgedScope })).map((item) => item.id), [request.id]);
  assert.deepEqual(await handler.handle({ context, command: 'identity.member-change-logs', input: forgedScope }), []);
});

test('group deletion is scoped to the authenticated administrator', async () => {
  const service = createPersistentMemberService({ repository: createInMemoryIdentityRepository(), idGenerator: (() => { let id = 0; return () => `record-${++id}`; })(), now });
  const handler = createPersistentIdentityCommandHandler({ service, now });
  const scopeA = { organizationId: 'org-1', managerId: 'admin-a' };
  const scopeB = { organizationId: 'org-1', managerId: 'admin-b' };
  await service.importRoster({ scope: scopeA, rows: [{ name: '甲', memberNo: '1', groups: ['同名群组'] }] });
  await service.importRoster({ scope: scopeB, rows: [{ name: '乙', memberNo: '2', groups: ['同名群组'] }] });
  await handler.handle({ context: { userId: 'admin-a', grants }, command: 'identity.delete-group', input: { ...scopeB, groupName: '同名群组' } });
  assert.deepEqual((await service.listMembers(scopeA))[0].groups, []);
  assert.deepEqual((await service.listMembers(scopeB))[0].groups, ['同名群组']);
});

test('uses the authenticated administrator for asynchronous reviews and rejects members without permission', async () => {
  const repository = createInMemoryIdentityRepository();
  let nextId = 1;
  const service = createPersistentMemberService({ repository, idGenerator: () => `record-${nextId++}`, now });
  const scope = { organizationId: 'org-1', managerId: 'admin-a' };

  await service.importRoster({ scope, rows: [{ name: '陈果', memberNo: '20260003' }] });
  const member = await service.claimMember({ scope, userId: 'member-a', name: '陈果', memberNo: '20260003' });
  const request = await service.submitMemberChangeRequest({ scope, memberProfileId: member.memberProfileId, userId: 'member-a', type: 'unbind', changes: {}, reason: '账号错误' });
  const handler = createPersistentIdentityCommandHandler({ service, now });

  const reviewed = await handler.handle({
    context: { userId: 'admin-a', grants },
    command: 'identity.review-member-change-request',
    input: { organizationId: 'org-1', managerId: 'admin-b', reviewerId: 'admin-b', requestId: request.id, decision: 'approved' },
  });
  assert.equal(reviewed.reviewerId, 'admin-a');
  await assert.rejects(
    () => handler.handle({
      context: { userId: 'member-a', grants: [{ userId: 'member-a', organizationId: 'org-1', role: 'member', status: 'active', effectiveFrom: '2026-08-01', permissionCodes: [] }] },
      command: 'identity.member-change-requests',
      input: { organizationId: 'org-1' },
    }),
    /permission/i,
  );
});

test('imports a roster into the authenticated administrator workspace', async () => {
  const repository = createInMemoryIdentityRepository();
  let nextId = 1;
  const service = createPersistentMemberService({ repository, idGenerator: () => `record-${nextId++}`, now });
  const handler = createPersistentIdentityCommandHandler({ service, now });
  const context = { userId: 'admin-a', grants };

  const imported = await handler.handle({
    context,
    command: 'identity.import-roster',
    input: {
      organizationId: 'org-1',
      managerId: 'admin-b',
      rows: [
        { name: ' 林青 ', memberNo: ' 20260001 ', groups: ['秋季成员；项目小组 A'] },
        { name: '周柠', memberNo: '20260002', groups: ['秋季成员'] },
      ],
    },
  });

  assert.deepEqual(imported.createdMembers.map((member) => ({ name: member.name, groups: member.groups })), [
    { name: '林青', groups: ['秋季成员', '项目小组 A'] },
    { name: '周柠', groups: ['秋季成员'] },
  ]);
  assert.deepEqual((await handler.handle({ context, command: 'identity.members', input: { organizationId: 'org-1', managerId: 'admin-b' } })).map((member) => member.name), ['林青', '周柠']);
  await assert.rejects(
    () => handler.handle({ context, command: 'identity.import-roster', input: { organizationId: 'org-1', rows: 'not-a-roster' } }),
    /roster rows/i,
  );
});
