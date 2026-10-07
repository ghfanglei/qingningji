import assert from 'node:assert/strict';
import test from 'node:test';

import { createWeChatSessionService } from '../src/wechat-session.ts';
import { createIdentityCloudFunction } from '../src/cloud-function-entry.ts';
import { createWebLoginService } from '../src/web-login.ts';
import { createCloudBaseIdentityRepository } from '../src/cloudbase-repository.ts';

function databaseWith(seed = {}) {
  const tables = new Map(Object.entries(seed).map(([name, records]) => [name, new Map(records.map((record) => [record.id, { ...record }]))]));
  const collection = (name) => {
    const records = tables.get(name) ?? new Map();
    tables.set(name, records);
    return {
      where(filter) {
        return { limit() { return { async get() { return { data: [...records.values()].filter((record) => Object.entries(filter).every(([key, value]) => record[key] === value)) }; } }; } };
      },
      doc(id) {
        return {
          async get() { return { data: records.get(id) }; },
          async set({ data }) { records.set(id, { ...data }); },
          async update({ data }) { records.set(id, { ...records.get(id), ...data }); },
        };
      },
    };
  };
  const database = { collection, tables, async runTransaction(work) { return work(database); } };
  return database;
}

test('WeChat sign-in creates one account and returns no organization access without a claimed profile or grant', async () => {
  const database = databaseWith();
  const service = createWeChatSessionService({ database, now: () => new Date('2026-10-04T00:00:00Z') });

  const first = await service.signIn('wx-123');
  const second = await service.signIn('wx-123');

  assert.equal(first.userId, second.userId);
  assert.deepEqual(first.organizations, []);
  assert.equal(database.tables.get('users').size, 1);
  assert.equal([...database.tables.get('users').values()][0].openId, 'wx-123');
});

test('WeChat sign-in returns claimed student and employee profiles with only effective grants', async () => {
  const database = databaseWith({
    users: [{ id: 'user-1', openId: 'wx-123', status: 'active' }],
    memberProfiles: [
      { id: 'student-1', userId: 'user-1', organizationId: 'org-a', name: '甲', memberNo: 'S001', personType: 'student' },
      { id: 'employee-1', userId: 'user-1', organizationId: 'org-b', name: '乙', memberNo: 'E001', personType: 'employee' },
    ],
    roleGrants: [
      { id: 'grant-1', userId: 'user-1', organizationId: 'org-a', role: 'member', status: 'active', effectiveFrom: '2026-01-01' },
      { id: 'grant-2', userId: 'user-1', organizationId: 'org-b', role: 'admin', status: 'active', effectiveFrom: '2026-01-01', effectiveTo: '2026-09-30' },
    ],
    organizations: [{ id: 'org-a', name: '甲组织' }, { id: 'org-b', name: '乙组织' }],
  });
  const session = await createWeChatSessionService({ database, now: () => new Date('2026-10-04T00:00:00Z') }).signIn('wx-123');

  assert.deepEqual(session.organizations.map(({ id, memberProfileId, personType, grants }) => ({ id, memberProfileId, personType, roles: grants.map((grant) => grant.role) })), [
    { id: 'org-a', memberProfileId: 'student-1', personType: 'student', roles: ['member'] },
    { id: 'org-b', memberProfileId: 'employee-1', personType: 'employee', roles: [] },
  ]);
});

test('an administrator can see an organization without a member profile', async () => {
  const database = databaseWith({
    users: [{ id: 'admin-1', openId: 'wx-admin', status: 'active' }],
    organizations: [{ id: 'org-real', name: '真实组织' }],
    roleGrants: [{ id: 'admin-grant', userId: 'admin-1', organizationId: 'org-real', role: 'super_admin', status: 'active', effectiveFrom: '2026-10-05' }],
  });
  const session = await createWeChatSessionService({ database, now: () => new Date('2026-10-05T00:00:00Z') }).signIn('wx-admin');
  assert.equal(session.organizations[0].name, '真实组织');
  assert.equal(session.organizations[0].grants[0].role, 'super_admin');
  assert.equal(session.organizations[0].memberName, '');
});

test('disabled platform account cannot sign in', async () => {
  const database = databaseWith({ users: [{ id: 'user-1', openId: 'wx-123', status: 'disabled' }] });
  await assert.rejects(() => createWeChatSessionService({ database }).signIn('wx-123'), /disabled/i);
});

test('identity.session uses the server supplied WeChat OpenID', async () => {
  const database = databaseWith();
  const handler = createIdentityCloudFunction({
    cloud: {
      init() {},
      database: () => database,
      getWXContext: () => ({ OPENID: 'trusted-openid' }),
    },
    now: () => new Date('2026-10-04T00:00:00Z'),
  });
  const session = await handler({ command: 'identity.session', userId: 'forged-user' });
  assert.equal(session.userId, 'wechat-user__trusted-openid');
});

test('shared environment uses only the authorized caller OpenID', async () => {
  const database = databaseWith();
  let wxContext = { OPENID: 'resource-openid', FROM_APPID: 'wxab3ada00206265b7', FROM_OPENID: 'caller-openid' };
  const handler = createIdentityCloudFunction({ cloud: { init() {}, database: () => database, getWXContext: () => wxContext } });
  const session = await handler({ command: 'identity.session' });
  assert.equal(session.userId, 'wechat-user__caller-openid');
  wxContext = { OPENID: 'resource-openid', FROM_APPID: 'other-app', FROM_OPENID: 'caller-openid' };
  await assert.rejects(() => handler({ command: 'identity.session' }), /trusted WeChat identity/);
});

test('a signed-in ordinary member may confirm a web login without management permission', async () => {
  const database = databaseWith({
    users: [{ id: 'manager-1', openId: 'manager-wx', status: 'active' }, { id: 'member-1', openId: 'member-wx', status: 'active' }],
    roleGrants: [{ id: 'grant-1', userId: 'manager-1', organizationId: 'org-a', role: 'admin', status: 'active', effectiveFrom: '2026-01-01' }],
  });
  const logins = createWebLoginService({ database, now: () => new Date('2026-10-04T00:00:00Z') });
  const challenge = await logins.start();
  let openId = 'member-wx';
  const handler = createIdentityCloudFunction({
    cloud: { init() {}, database: () => database, getWXContext: () => ({ OPENID: openId }) },
    now: () => new Date('2026-10-04T00:00:00Z'),
  });
  assert.deepEqual(await handler({ command: 'identity.confirm-web-login', challengeId: challenge.challengeId }), { status: 'confirmed' });
  const managerChallenge = await logins.start();
  openId = 'manager-wx';
  assert.deepEqual(await handler({ command: 'identity.confirm-web-login', challengeId: managerChallenge.challengeId }), { status: 'confirmed' });
});

test('student or employee claim binds the trusted account and grants member access', async () => {
  const database = databaseWith({
    memberProfiles: [{ id: 'person-1', organizationId: 'org-1', managerId: 'manager-1', name: '学生甲', memberNo: 'S001', personType: 'student' }],
  });
  const handler = createIdentityCloudFunction({ cloud: { init() {}, database: () => database, getWXContext: () => ({ OPENID: 'wx-123' }) }, now: () => new Date('2026-10-04T00:00:00Z') });
  const claimed = await handler({ command: 'claimMember', organizationId: 'org-1', name: '学生甲', memberNo: 'S001' });
  assert.equal(claimed.userId, 'wechat-user__wx-123');
  const session = await handler({ command: 'identity.session' });
  assert.equal(session.organizations[0].personType, 'student');
  assert.deepEqual(session.organizations[0].grants.map((grant) => grant.role), ['member']);
});

test('first-time claim finds the same person by name and number without asking for organization ID', async () => {
  const database = databaseWith({ memberProfiles: [
    { id: 'a', organizationId: 'org-1', managerId: 'manager-a', name: '学生甲', memberNo: 'S001', groups: ['一班'] },
    { id: 'b', organizationId: 'org-2', managerId: 'manager-b', name: '学生甲', memberNo: 'S001', groups: ['二班'] },
  ], organizations: [{ id: 'org-1', name: '学校一' }, { id: 'org-2', name: '学校二' }] });
  const handler = createIdentityCloudFunction({ cloud: { init() {}, database: () => database, getWXContext: () => ({ OPENID: 'wx-claim' }) } });
  const result = await handler({ command: 'claimMember', name: '学生甲', memberNo: 'S001' });
  assert.deepEqual(result.memberProfileIds, ['a', 'b']);
  const session = await handler({ command: 'identity.session' });
  assert.deepEqual(session.organizations.map((item) => item.id).sort(), ['org-1', 'org-2']);
});

test('same number in two manager rosters binds to one WeChat account without merging rosters', async () => {
  const database = databaseWith({
    memberProfiles: [
      { id: 'a', organizationId: 'org-1', managerId: 'manager-a', name: '学生甲', memberNo: 'S001', groups: ['一班'] },
      { id: 'b', organizationId: 'org-1', managerId: 'manager-b', name: '学生甲', memberNo: 'S001', groups: ['二班'] },
    ],
    organizations: [{ id: 'org-1', name: '学校' }],
  });
  let openId = 'wx-1';
  const handler = createIdentityCloudFunction({ cloud: { init() {}, database: () => database, getWXContext: () => ({ OPENID: openId }) } });
  const result = await handler({ command: 'claimMember', organizationId: 'org-1', name: '学生甲', memberNo: 'S001' });
  assert.deepEqual(result.memberProfileIds, ['a', 'b']);
  assert.equal(database.tables.get('memberProfiles').get('a').groups[0], '一班');
  assert.equal(database.tables.get('memberProfiles').get('b').groups[0], '二班');
  const session = await handler({ command: 'identity.session' });
  assert.deepEqual(session.organizations[0].memberWorkspaces.map((workspace) => workspace.managerId), ['manager-a', 'manager-b']);
  openId = 'wx-2';
  await assert.rejects(() => handler({ command: 'claimMember', organizationId: 'org-1', name: '学生甲', memberNo: 'S001' }), /已绑定其他微信账号/);
});

test('a later manager import inherits the existing identity and keeps its own groups', async () => {
  const database = databaseWith({ memberProfiles: [
    { id: 'a', organizationId: 'org-1', managerId: 'manager-a', name: '学生甲', memberNo: 'S001', userId: 'wechat-user__wx-1', groups: ['一班'] },
  ] });
  const repository = createCloudBaseIdentityRepository({ database });
  const created = await repository.insertMembers([{ id: 'b', organizationId: 'org-1', managerId: 'manager-b', name: '学生甲', memberNo: 'S001', groups: ['二班'] }]);
  assert.equal(created[0].userId, 'wechat-user__wx-1');
  assert.deepEqual(database.tables.get('memberProfiles').get('a').groups, ['一班']);
  assert.deepEqual(database.tables.get('memberProfiles').get('b').groups, ['二班']);
  await assert.rejects(() => repository.insertMembers([{ id: 'c', organizationId: 'org-1', managerId: 'manager-c', name: '另一人', memberNo: 'S001', groups: [] }]), /已属于其他姓名/);
});
