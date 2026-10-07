import assert from 'node:assert/strict';
import test from 'node:test';

import { createManagerApplications } from '../src/manager-applications.ts';
import { createMemoryCloudDatabase } from '../../task/test/support/memory-cloud-database.mjs';

const now = () => new Date('2026-10-06T02:00:00Z');

test('a claimed member applies and only the organization super administrator can approve', async () => {
  const database = createMemoryCloudDatabase();
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '真实组织' } });
  await database.collection('roleGrants').doc('super-1').set({ data: { id: 'super-1', userId: 'super-1', organizationId: 'org-1', role: 'super_admin', status: 'active', effectiveFrom: '2026-01-01' } });
  await database.collection('memberProfiles').doc('member-1').set({ data: { id: 'member-1', userId: 'user-1', organizationId: 'org-1', managerId: 'manager-1', name: '申请人', status: 'active' } });
  const service = createManagerApplications({ database, now });
  await assert.rejects(() => service.submit({ userId: 'outsider', organizationId: 'org-1', purpose: '负责课程任务' }), /姓名/);
  const application = await service.submit({ userId: 'user-1', organizationId: 'org-1', purpose: '负责课程任务' });
  assert.equal(application.status, 'pending');
  await assert.rejects(() => service.submit({ userId: 'user-1', organizationId: 'org-1', purpose: '再次申请' }), /待审核/);
  assert.equal((await service.mine({ userId: 'user-1', organizationId: 'org-1' })).length, 1);
  await assert.rejects(() => service.review({ reviewerId: 'ordinary-admin', organizationId: 'org-1', applicationId: application.id, decision: 'approved', permissionCodes: ['member.manage'] }), /超级管理员/);
  await assert.rejects(() => service.review({ reviewerId: 'super-1', organizationId: 'org-2', applicationId: application.id, decision: 'approved', permissionCodes: ['member.manage'] }), /超级管理员/);
  await assert.rejects(() => service.review({ reviewerId: 'super-1', organizationId: 'org-1', applicationId: application.id, decision: 'approved', permissionCodes: ['task.manage'] }), /人员管理与任务管理/);
  const reviewed = await service.review({ reviewerId: 'super-1', organizationId: 'org-1', applicationId: application.id, decision: 'approved', permissionCodes: ['member.manage', 'task.manage'] });
  assert.equal(reviewed.status, 'approved');
  assert.equal((await database.collection('managerApplications').doc(encodeURIComponent(application.id)).get()).data.status, 'approved');
  const grants = (await database.collection('roleGrants').where({ userId: 'user-1', organizationId: 'org-1', role: 'admin' }).get()).data;
  assert.deepEqual(grants[0].permissionCodes, ['member.manage', 'task.manage']);
  assert.equal((await service.listAdmins({ reviewerId: 'super-1', organizationId: 'org-1' })).length, 1);
  await service.revokeAdmin({ reviewerId: 'super-1', organizationId: 'org-1', grantId: grants[0].id });
  assert.equal((await database.collection('roleGrants').doc(encodeURIComponent(grants[0].id)).get()).data.status, 'revoked');
  assert.equal((await database.collection('managerApplications').doc(encodeURIComponent(application.id)).get()).data.status, 'revoked');
  await assert.rejects(() => service.revokeAdmin({ reviewerId: 'ordinary-admin', organizationId: 'org-1', grantId: grants[0].id }), /超级管理员/);
  await assert.rejects(() => service.review({ reviewerId: 'super-1', organizationId: 'org-1', applicationId: application.id, decision: 'rejected', permissionCodes: [] }), /已处理/);
});

test('rejecting an application does not grant management access', async () => {
  const database = createMemoryCloudDatabase();
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '真实组织' } });
  await database.collection('memberProfiles').doc('member-1').set({ data: { id: 'member-1', userId: 'user-1', organizationId: 'org-1', managerId: 'manager-1', name: '申请人', status: 'active' } });
  await database.collection('roleGrants').doc('super-1').set({ data: { id: 'super-1', userId: 'super-1', organizationId: 'org-1', role: 'super_admin', status: 'active', effectiveFrom: '2026-01-01' } });
  const service = createManagerApplications({ database, now });
  const application = await service.submit({ userId: 'user-1', organizationId: 'org-1', purpose: '负责课程任务' });
  await service.review({ reviewerId: 'super-1', organizationId: 'org-1', applicationId: application.id, decision: 'rejected', permissionCodes: [] });
  assert.equal((await database.collection('managerApplications').doc(encodeURIComponent(application.id)).get()).data.status, 'rejected');
  assert.deepEqual((await database.collection('roleGrants').where({ userId: 'user-1', role: 'admin' }).get()).data, []);
});

test('approval rolls back the grant when the application review cannot finish', async () => {
  const database = createMemoryCloudDatabase();
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '真实组织' } });
  await database.collection('roleGrants').doc('super-1').set({ data: { id: 'super-1', userId: 'super-1', organizationId: 'org-1', role: 'super_admin', status: 'active', effectiveFrom: '2026-01-01' } });
  const service = createManagerApplications({ database, now });
  const application = await service.submit({ userId: 'user-1', organizationId: 'org-1', applicantName: '申请人', purpose: '负责课程任务' });
  const originalRunTransaction = database.runTransaction.bind(database);
  database.runTransaction = (callback) => originalRunTransaction((transaction) => callback({
    collection(name) {
      const collection = transaction.collection(name);
      if (name !== 'auditLogs') return collection;
      return { ...collection, doc(key) { return { ...collection.doc(key), async set() { throw new Error('audit unavailable'); } }; } };
    },
  }));
  await assert.rejects(() => service.review({ reviewerId: 'super-1', organizationId: 'org-1', applicationId: application.id, decision: 'approved', permissionCodes: ['member.manage', 'task.manage'] }), /audit unavailable/);
  assert.equal((await database.collection('managerApplications').doc(encodeURIComponent(application.id)).get()).data.status, 'pending');
  assert.deepEqual((await database.collection('roleGrants').where({ userId: 'user-1', role: 'admin' }).get()).data, []);
});

test('unclaimed account may apply to a real organization and remains separate from the member roster', async () => {
  const database = createMemoryCloudDatabase();
  await database.collection('organizations').doc('org-1').set({ data: { id: 'org-1', name: '真实组织' } });
  await database.collection('roleGrants').doc('super-1').set({ data: { id: 'super-1', userId: 'super-1', organizationId: 'org-1', role: 'super_admin', status: 'active', effectiveFrom: '2026-01-01' } });
  const service = createManagerApplications({ database, now });
  await assert.rejects(() => service.submit({ userId: 'user-2', organizationId: 'missing', applicantName: '申请人', purpose: '管理课程任务' }), /组织编号不存在/);
  const application = await service.submit({ userId: 'user-2', organizationId: 'org-1', applicantName: '申请人', memberNo: 'E002', purpose: '管理课程任务' });
  assert.equal(application.rosterClaimed, false);
  assert.equal(application.memberNo, 'E002');
  const reviewed = await service.review({ reviewerId: 'super-1', organizationId: 'org-1', applicationId: application.id, decision: 'approved', permissionCodes: ['member.manage', 'task.manage'] });
  assert.equal(reviewed.status, 'approved');
  assert.deepEqual((await database.collection('memberProfiles').where({ userId: 'user-2' }).get()).data, []);
  assert.equal((await service.listAdmins({ reviewerId: 'super-1', organizationId: 'org-1' }))[0].displayName, '申请人');
});
