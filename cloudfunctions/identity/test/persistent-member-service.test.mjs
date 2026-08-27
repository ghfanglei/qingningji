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
