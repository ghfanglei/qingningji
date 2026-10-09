import assert from 'node:assert/strict';
import test from 'node:test';

import { createWebApi } from '../src/web-api.ts';
import { createWebLoginService } from '../src/web-login.ts';
import { createIdentityCloudFunction } from '../src/cloud-function-entry.ts';

function memoryDatabase() {
  const tables = new Map();
  const collection = (name) => {
    const table = tables.get(name) ?? new Map();
    tables.set(name, table);
    return {
      where(filter) {
        const query = (offset = 0, size = Infinity) => ({
          skip(nextOffset) { return query(nextOffset, size); },
          limit(nextSize) { return query(offset, nextSize); },
          async get() { return { data: [...table.values()].filter((record) => Object.entries(filter).every(([key, value]) => record[key] === value)).slice(offset, offset + size) }; },
        });
        return query();
      },
      doc(id) { return {
        async get() { return { data: table.get(id) }; },
        async set({ data }) { table.set(id, { ...data }); },
        async update({ data }) { table.set(id, { ...table.get(id), ...data }); },
      }; },
    };
  };
  const database = { collection, async runTransaction(work) { return work(database); } };
  return database;
}

test('a roster identity claimed on the web is available to the same WeChat account in the mini program', async () => {
  const database = memoryDatabase();
  const now = () => new Date('2026-10-07T01:00:00Z');
  const openId = 'caller-openid';
  const profile = { id: 'person-1', organizationId: 'org-1', managerId: 'manager-1', name: '成员甲', memberNo: 'S001', groups: ['一班'], status: 'active' };
  await database.collection('memberProfiles').doc(profile.id).set({ data: profile });
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '组织甲' } });
  await database.collection('checkinDevices').doc('beacon-1').set({ data: { id: 'beacon-1', status: 'approved', organizationId: 'org-1', managerId: 'manager-1', uuid: 'a1b2c3d4-1111-2222-3333-444455556666', major: 1, minor: 2 } });
  await database.collection('checkinSessions').doc('session-1').set({ data: { id: 'session-1', organizationId: 'org-1', managerId: 'manager-1', name: '上午签到', participants: [{ id: profile.id }], deviceId: 'beacon-1', startsAt: '2026-10-07T01:00:00Z', onTimeUntil: '2026-10-07T01:10:00Z', closesAt: '2026-10-07T01:30:00Z' } });
  const mini = createIdentityCloudFunction({ cloud: { init() {}, database: () => database, getWXContext: () => ({ OPENID: 'resource-openid', FROM_APPID: 'wxab3ada00206265b7', FROM_OPENID: openId }) }, now });
  const login = createWebLoginService({ database, now });
  const challenge = await login.start();
  await mini({ command: 'identity.confirm-web-login', challengeId: challenge.challengeId });
  const cookie = `qingning_session=${(await login.poll({ challengeId: challenge.challengeId, verifier: challenge.verifier })).sessionToken}`;
  const api = createWebApi({ database, now, qrDataUrl: async () => '' });
  const request = (route, body = {}) => api({ httpMethod: 'POST', path: `/api/${route}`, headers: { cookie }, body: JSON.stringify(body) });
  assert.equal((await request('account.claim', { organizationId: 'org-1', name: '成员甲', memberNo: 'S001' })).statusCode, 200);
  const session = await mini({ command: 'identity.session' });
  assert.equal(session.organizations[0].memberProfileId, profile.id);
  assert.equal((await mini({ command: 'checkin.mine' }))[0].id, 'session-1');
  assert.equal(JSON.parse((await request('checkin.mine')).body)[0].id, 'session-1');
});

test('web API exchanges a confirmed scan for an HttpOnly session and reads live grants', async () => {
  const database = memoryDatabase();
  const now = () => new Date('2026-10-04T00:00:00Z');
  await database.collection('roleGrants').doc('grant-1').set({ data: { id: 'grant-1', userId: 'manager-1', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-01-01', permissionCodes: ['member.manage'] } });
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '真实组织' } });
  let encodedScene = '';
  const api = createWebApi({ database, now, qrDataUrl: async (scene) => { encodedScene = scene; return 'data:image/png;base64,test'; } });
  const request = (path, body = {}, cookie = '') => api({ httpMethod: 'POST', path, headers: { cookie }, body: JSON.stringify(body) });

  const started = await request('/api/auth/start');
  assert.equal(started.statusCode, 200);
  const challenge = JSON.parse(started.body);
  assert.equal(challenge.qrImage, 'data:image/png;base64,test');
  assert.equal(encodedScene, challenge.challengeId);
  assert.equal((await request('/api/auth/poll', challenge)).statusCode, 202);

  await createWebLoginService({ database, now }).confirm({ challengeId: challenge.challengeId, userId: 'manager-1' });
  const polled = await request('/api/auth/poll', challenge);
  assert.equal(polled.statusCode, 200);
  assert.match(polled.headers['Set-Cookie'], /HttpOnly; Secure; SameSite=Strict/);
  const cookie = polled.headers['Set-Cookie'].split(';')[0];
  const session = await request('/api/auth/me', {}, cookie);
  assert.deepEqual(JSON.parse(session.body).organizations.map((organization) => organization.name), ['真实组织']);

  await database.collection('roleGrants').doc('grant-1').update({ data: { status: 'revoked' } });
  const afterRevoke = await request('/api/auth/me', {}, cookie);
  assert.equal(afterRevoke.statusCode, 200);
  assert.deepEqual(JSON.parse(afterRevoke.body).organizations, []);
});

test('auth me reuses user-scoped applications when a manager also has a roster profile', async () => {
  const database = memoryDatabase();
  const now = () => new Date('2026-10-09T02:00:00Z');
  await database.collection('users').doc('manager-1').set({ data: { id: 'manager-1', displayName: '普通管理员' } });
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '青柠集ONE' } });
  await database.collection('roleGrants').doc('grant-1').set({ data: { id: 'grant-1', userId: 'manager-1', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-01-01', permissionCodes: ['member.manage', 'task.manage'] } });
  await database.collection('memberProfiles').doc('profile-1').set({ data: { id: 'profile-1', userId: 'manager-1', organizationId: 'org-1', managerId: 'super-1', name: '普通管理员', memberNo: 'T001', status: 'active' } });
  await database.collection('managerApplications').doc('application-1').set({ data: { id: 'application-1', userId: 'manager-1', organizationId: 'org-1', status: 'approved', createdAt: '2026-10-08T00:00:00Z' } });
  const login = createWebLoginService({ database, now });
  const challenge = await login.start();
  await login.confirm({ challengeId: challenge.challengeId, userId: 'manager-1' });
  const token = (await login.poll({ challengeId: challenge.challengeId, verifier: challenge.verifier })).sessionToken;
  const api = createWebApi({ database, now, qrDataUrl: async () => '' });
  const response = await api({ httpMethod: 'POST', path: '/api/auth/me', headers: { cookie: `qingning_session=${token}` }, body: '{}' });
  assert.equal(response.statusCode, 200);
  const identity = JSON.parse(response.body);
  assert.equal(identity.organizations[0].role, 'admin');
  assert.equal(identity.memberOrganizations[0].applicationStatus, 'approved');
});

test('only a current super administrator can review manager applications through web API', async () => {
  const database = memoryDatabase();
  const now = () => new Date('2026-10-06T02:00:00Z');
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '真实组织' } });
  for (const grant of [
    { id: 'super', userId: 'super', organizationId: 'org-1', role: 'super_admin', status: 'active', effectiveFrom: '2026-01-01' },
    { id: 'admin', userId: 'admin', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-01-01' },
    { id: 'member', userId: 'applicant', organizationId: 'org-1', role: 'member', status: 'active', effectiveFrom: '2026-01-01', permissionCodes: [] },
  ]) await database.collection('roleGrants').doc(grant.id).set({ data: grant });
  await database.collection('memberProfiles').doc('member').set({ data: { id: 'member', userId: 'applicant', organizationId: 'org-1', name: '申请人', status: 'active' } });
  const api = createWebApi({ database, now, qrDataUrl: async () => 'data:image/png;base64,test' });
  const request = (route, body, cookie = '') => api({ httpMethod: 'POST', path: `/api/${route}`, headers: { cookie }, body: JSON.stringify(body) });
  const login = createWebLoginService({ database, now });
  async function cookieFor(userId) {
    const challenge = await login.start();
    await login.confirm({ challengeId: challenge.challengeId, userId });
    return `qingning_session=${(await login.poll({ challengeId: challenge.challengeId, verifier: challenge.verifier })).sessionToken}`;
  }
  const adminCookie = await cookieFor('admin');
  const superCookie = await cookieFor('super');
  const applicantCookie = await cookieFor('applicant');
  assert.equal((await request('identity.members', { organizationId: 'org-1' }, applicantCookie)).statusCode, 403);
  assert.equal((await request('manager-applications.list', { organizationId: 'org-1' }, adminCookie)).statusCode, 403);
  const { createManagerApplications } = await import('../src/manager-applications.ts');
  const application = await createManagerApplications({ database, now }).submit({ userId: 'applicant', organizationId: 'org-1', purpose: '负责课程任务' });
  const response = await request('manager-applications.review', { organizationId: 'org-1', applicationId: application.id, decision: 'approved', permissionCodes: ['member.manage', 'task.manage'] }, superCookie);
  assert.equal(response.statusCode, 200);
  assert.equal(JSON.parse(response.body).status, 'approved');
  const members = await request('identity.members', { organizationId: 'org-1' }, applicantCookie);
  assert.equal(members.statusCode, 200);
  assert.deepEqual(JSON.parse(members.body), []);
});

test('manager can update only the signed-in account display name', async () => {
  const database = memoryDatabase();
  const now = () => new Date('2026-10-06T02:00:00Z');
  await database.collection('users').doc('manager-1').set({ data: { id: 'manager-1', displayName: '原名称' } });
  await database.collection('roleGrants').doc('grant-1').set({ data: { id: 'grant-1', userId: 'manager-1', organizationId: 'org-1', role: 'admin', status: 'active', effectiveFrom: '2026-01-01' } });
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '组织' } });
  const login = createWebLoginService({ database, now });
  const challenge = await login.start();
  await login.confirm({ challengeId: challenge.challengeId, userId: 'manager-1' });
  const token = (await login.poll({ challengeId: challenge.challengeId, verifier: challenge.verifier })).sessionToken;
  const api = createWebApi({ database, now, qrDataUrl: async () => '' });
  const request = (route, body) => api({ httpMethod: 'POST', path: `/api/${route}`, headers: { cookie: `qingning_session=${token}` }, body: JSON.stringify(body) });
  assert.equal((await request('account.update', { displayName: '' })).statusCode, 400);
  assert.equal((await request('account.update', { displayName: '新名称', userId: 'another-user' })).statusCode, 200);
  assert.equal((await database.collection('users').doc('manager-1').get()).data.displayName, '新名称');
  assert.equal(JSON.parse((await request('auth/me', {})).body).organizations[0].displayName, '新名称');
});

test('ordinary WeChat account receives onboarding state and may apply only after claiming a roster record', async () => {
  const database = memoryDatabase();
  const now = () => new Date('2026-10-06T02:00:00Z');
  await database.collection('users').doc('member-1').set({ data: { id: 'member-1', status: 'active' } });
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '真实组织' } });
  await database.collection('roleGrants').doc('super-1').set({ data: { id: 'super-1', userId: 'super-1', organizationId: 'org-1', role: 'super_admin', status: 'active', effectiveFrom: '2026-01-01' } });
  const login = createWebLoginService({ database, now });
  const challenge = await login.start();
  await login.confirm({ challengeId: challenge.challengeId, userId: 'member-1' });
  const token = (await login.poll({ challengeId: challenge.challengeId, verifier: challenge.verifier })).sessionToken;
  const api = createWebApi({ database, now, qrDataUrl: async () => '' });
  const request = (route, body = {}) => api({ httpMethod: 'POST', path: `/api/${route}`, headers: { cookie: `qingning_session=${token}` }, body: JSON.stringify(body) });
  const before = await request('auth/me');
  assert.equal(before.statusCode, 200);
  assert.deepEqual(JSON.parse(before.body).memberOrganizations, []);
  assert.deepEqual(JSON.parse(before.body).availableOrganizations.map((item) => item.name), ['真实组织']);
  assert.equal((await request('task.mine', { memberProfileId: 'profile-1' })).statusCode, 403);
  assert.equal((await request('manager-applications.submit', { organizationId: 'org-1', purpose: '管理课程任务' })).statusCode, 400);
  await database.collection('memberProfiles').doc('profile-1').set({ data: { id: 'profile-1', organizationId: 'org-1', managerId: 'manager-1', name: '学员甲', memberNo: 'S001', status: 'active' } });
  assert.deepEqual(JSON.parse((await request('account.claim-options', { name: '学员甲', memberNo: 'S001' })).body), [{ id: 'org-1', name: '真实组织' }]);
  await database.collection('organizations').doc('org-2').set({ data: { id: 'org-2', name: '第二组织' } });
  await database.collection('memberProfiles').doc('profile-2').set({ data: { id: 'profile-2', organizationId: 'org-2', managerId: 'manager-2', name: '学员甲', memberNo: 'S001', status: 'active' } });
  assert.deepEqual(JSON.parse((await request('account.claim-options', { name: '学员甲', memberNo: 'S001' })).body).map((item) => item.name), ['真实组织', '第二组织']);
  assert.equal((await request('account.claim', { organizationId: 'org-1', name: '学员甲', memberNo: 'bad' })).statusCode, 400);
  assert.equal((await request('account.claim', { organizationId: 'org-1', name: '学员甲', memberNo: 'S001' })).statusCode, 200);
  const after = await request('auth/me');
  assert.deepEqual(JSON.parse(after.body).memberOrganizations.map((item) => item.name), ['真实组织']);
  assert.deepEqual(JSON.parse(after.body).memberOrganizations[0].memberWorkspaces.map((item) => item.id), ['profile-1']);
  assert.deepEqual(JSON.parse((await request('task.mine', { memberProfileId: 'profile-1' })).body), []);
  assert.equal((await request('task.mine', { memberProfileId: 'profile-2' })).statusCode, 403);
  const submitted = await request('manager-applications.submit', { organizationId: 'org-1', purpose: '管理课程任务', feeAcknowledged: true });
  assert.equal(submitted.statusCode, 200);
  assert.equal(JSON.parse((await request('auth/me')).body).memberOrganizations[0].applicationStatus, 'pending');
  assert.equal(JSON.parse((await request('auth/me')).body).accountApplications[0].createdAt, now().toISOString());
  await database.collection('managerApplications').doc(encodeURIComponent(JSON.parse(submitted.body).id)).update({ data: { status: 'rejected', reviewedAt: now().toISOString() } });
  assert.equal(JSON.parse((await request('auth/me')).body).accountApplications[0].reviewedAt, now().toISOString());
  assert.equal((await request('manager-applications.list', { organizationId: 'org-1' })).statusCode, 403);
});
