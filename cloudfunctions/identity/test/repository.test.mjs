import assert from 'node:assert/strict';
import test from 'node:test';

import { createInMemoryIdentityRepository } from '../src/repository.ts';

test('isolates members by administrator workspace and claims a member only once', async () => {
  const repository = createInMemoryIdentityRepository();
  await repository.insertMembers([
    { id: 'member-a', organizationId: 'org-1', managerId: 'manager-a', name: '林青', memberNo: '20260001', groups: ['秋季成员'] },
    { id: 'member-b', organizationId: 'org-1', managerId: 'manager-b', name: '周柠', memberNo: '20260002', groups: ['其他群组'] },
  ]);

  assert.deepEqual((await repository.listMembers({ organizationId: 'org-1', managerId: 'manager-a' })).map((member) => member.name), ['林青']);
  assert.deepEqual((await repository.listMembers({ organizationId: 'org-1', managerId: 'manager-b' })).map((member) => member.name), ['周柠']);
  assert.deepEqual(await repository.claimMember({ organizationId: 'org-1', managerId: 'manager-a', memberId: 'member-a', userId: 'wx-user-1' }), {
    id: 'member-a', organizationId: 'org-1', managerId: 'manager-a', name: '林青', memberNo: '20260001', groups: ['秋季成员'], userId: 'wx-user-1',
  });
  assert.equal(await repository.claimMember({ organizationId: 'org-1', managerId: 'manager-a', memberId: 'member-a', userId: 'wx-user-2' }), undefined);
  assert.equal((await repository.listMembers({ organizationId: 'org-1', managerId: 'manager-a' }))[0].userId, 'wx-user-1');
});

test('persists change requests and logs within the administrator scope without leaking mutable values', async () => {
  const repository = createInMemoryIdentityRepository();
  const request = { id: 'change-1', organizationId: 'org-1', managerId: 'manager-a', memberProfileId: 'member-a', userId: 'wx-user-1', type: 'profile', before: { name: '林青', memberNo: '20260001' }, changes: { name: '林青柠' }, reason: '姓名有误', status: 'pending', requestedAt: '2026-09-01T08:00:00Z' };
  const log = { id: 'log-1', organizationId: 'org-1', managerId: 'manager-a', memberProfileId: 'member-a', requestId: 'change-1', type: 'profile', action: 'approved', before: { name: '林青', memberNo: '20260001' }, after: { name: '林青柠', memberNo: '20260001' }, operatorId: 'admin-a', operatedAt: '2026-09-01T08:10:00Z' };

  await repository.saveChangeRequest(request);
  await repository.saveChangeLog(log);
  request.changes.name = '外部修改';
  const requests = await repository.listChangeRequests({ organizationId: 'org-1', managerId: 'manager-a' });
  requests[0].before.name = '错误写入';

  assert.equal((await repository.listChangeRequests({ organizationId: 'org-1', managerId: 'manager-a' }))[0].changes.name, '林青柠');
  assert.equal((await repository.listChangeRequests({ organizationId: 'org-1', managerId: 'manager-a' }))[0].before.name, '林青');
  assert.deepEqual(await repository.listChangeRequests({ organizationId: 'org-1', managerId: 'manager-b' }), []);
  assert.deepEqual((await repository.listChangeLogs({ organizationId: 'org-1', managerId: 'manager-a' })).map((item) => item.id), ['log-1']);
  assert.deepEqual(await repository.listChangeLogs({ organizationId: 'org-1', managerId: 'manager-b' }), []);
});
