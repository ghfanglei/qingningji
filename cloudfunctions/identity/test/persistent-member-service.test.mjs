import assert from 'node:assert/strict';
import test from 'node:test';

import { createPersistentMemberService } from '../src/persistent-member-service.ts';
import { createInMemoryIdentityRepository } from '../src/repository.ts';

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
  await assert.rejects(
    () => service.importRoster({ scope: { organizationId: 'org-1', managerId: 'manager-a' }, rows: [{ name: '林青', memberNo: '20260001' }] }),
    /duplicate/i,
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
