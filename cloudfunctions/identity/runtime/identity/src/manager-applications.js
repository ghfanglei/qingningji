"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createManagerApplications = createManagerApplications;
const node_crypto_1 = require("node:crypto");
const allowedPermissions = new Set(['member.manage', 'task.manage']);
const id = (value) => encodeURIComponent(value);
const rows = async (database, collection, filter) => (await database.collection(collection).where(filter).limit(1000).get()).data ?? [];
const effective = (grant, on) => grant.status === 'active' && (grant.effectiveFrom ?? grant.startAt) <= on && (!(grant.effectiveTo ?? grant.endAt) || (grant.effectiveTo ?? grant.endAt) >= on);
function createManagerApplications({ database, now = () => new Date() }) {
    return {
        async submit({ userId, organizationId, purpose, applicantName = '', memberNo = '' }) {
            organizationId = organizationId.trim();
            const trimmed = purpose.trim();
            if (!organizationId || trimmed.length < 4 || trimmed.length > 300)
                throw new Error('请填写 4 至 300 字的管理用途。');
            const organization = (await database.collection('organizations').doc(id(organizationId)).get()).data;
            if (!organization)
                throw new Error('组织编号不存在，请核对后重试。');
            const on = now().toISOString().slice(0, 10);
            const supervisors = await rows(database, 'roleGrants', { organizationId, role: 'super_admin' });
            if (!supervisors.some((grant) => effective(grant, on)))
                throw new Error('该组织暂未设置超级管理员，无法审核申请。');
            const profiles = await rows(database, 'memberProfiles', { userId, organizationId });
            const profile = profiles.find((item) => item.status !== 'archived');
            const submittedName = applicantName.trim();
            const submittedNumber = memberNo.trim();
            if (!profile && (submittedName.length < 2 || submittedName.length > 40))
                throw new Error('未认领名册时，请填写 2 至 40 个字的姓名。');
            if (submittedNumber.length > 64)
                throw new Error('学号或工号不能超过 64 个字符。');
            const grants = await rows(database, 'roleGrants', { userId, organizationId });
            if (grants.some((grant) => (grant.role === 'admin' || grant.role === 'super_admin') && effective(grant, on)))
                throw new Error('当前账号已有该组织的管理权限。');
            const previous = await rows(database, 'managerApplications', { userId, organizationId });
            if (previous.some((item) => item.status === 'pending'))
                throw new Error('已有待审核申请，请勿重复提交。');
            const timestamp = now().toISOString();
            const application = {
                id: `manager-application-${(0, node_crypto_1.randomUUID)()}`, organizationId, userId,
                applicantName: String(profile?.name ?? submittedName), memberNo: String(profile?.memberNo ?? submittedNumber),
                rosterClaimed: Boolean(profile), purpose: trimmed, status: 'pending',
                createdAt: timestamp, updatedAt: timestamp, createdBy: userId,
            };
            await database.collection('managerApplications').doc(id(application.id)).set({ data: application });
            return application;
        },
        async mine({ userId, organizationId }) {
            return (await rows(database, 'managerApplications', { userId, organizationId })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        },
        async list({ reviewerId, organizationId }) {
            await requireSuperAdministrator(database, reviewerId, organizationId, now());
            return (await rows(database, 'managerApplications', { organizationId })).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        },
        async listAdmins({ reviewerId, organizationId }) {
            await requireSuperAdministrator(database, reviewerId, organizationId, now());
            const grants = (await rows(database, 'roleGrants', { organizationId, role: 'admin' })).filter((grant) => grant.status === 'active');
            return Promise.all(grants.map(async (grant) => {
                const profiles = await rows(database, 'memberProfiles', { organizationId, userId: String(grant.userId) });
                return { id: String(grant.id ?? grant._id), userId: String(grant.userId), displayName: String(profiles.find((profile) => profile.status !== 'archived')?.name ?? grant.applicantName ?? '管理员'), permissionCodes: Array.isArray(grant.permissionCodes) ? grant.permissionCodes : [], effectiveFrom: grant.effectiveFrom ?? grant.startAt ?? '' };
            }));
        },
        async revokeAdmin({ reviewerId, organizationId, grantId }) {
            await requireSuperAdministrator(database, reviewerId, organizationId, now());
            const ref = database.collection('roleGrants').doc(id(grantId));
            const grant = (await ref.get()).data;
            if (!grant || grant.organizationId !== organizationId || grant.role !== 'admin' || grant.status !== 'active')
                throw new Error('管理员授权不存在或已停用。');
            const timestamp = now().toISOString();
            await ref.update({ data: { status: 'revoked', updatedAt: timestamp, revokedAt: timestamp, revokedBy: reviewerId } });
            const approved = (await rows(database, 'managerApplications', { userId: String(grant.userId), organizationId }))
                .filter((item) => item.status === 'approved')
                .sort((left, right) => String(right.reviewedAt ?? right.createdAt).localeCompare(String(left.reviewedAt ?? left.createdAt)))[0];
            if (approved)
                await database.collection('managerApplications').doc(id(String(approved.id ?? approved._id))).update({ data: {
                        status: 'revoked', updatedAt: timestamp, revokedAt: timestamp, revokedBy: reviewerId,
                    } });
            const logId = `admin-grant-revoke-${(0, node_crypto_1.randomUUID)()}`;
            await database.collection('auditLogs').doc(id(logId)).set({ data: {
                    id: logId, organizationId, actorId: reviewerId, subjectId: grant.userId,
                    targetType: 'roleGrant', targetId: grantId, action: 'admin_grant.revoked',
                    createdAt: timestamp, updatedAt: timestamp, createdBy: reviewerId,
                } });
            return { grantId, status: 'revoked' };
        },
        async review({ reviewerId, organizationId, applicationId, decision, permissionCodes }) {
            await requireSuperAdministrator(database, reviewerId, organizationId, now());
            if (decision !== 'approved' && decision !== 'rejected')
                throw new Error('审核结果无效。');
            const permissions = [...new Set(permissionCodes)];
            if (decision === 'approved' && (permissions.length !== allowedPermissions.size || permissions.some((code) => !allowedPermissions.has(code))))
                throw new Error('当前管理员授权需同时包含人员管理与任务管理。');
            const timestamp = now().toISOString();
            const initial = (await database.collection('managerApplications').doc(id(applicationId)).get()).data;
            if (!initial || initial.organizationId !== organizationId)
                throw new Error('申请不存在。');
            if (initial.status !== 'pending')
                throw new Error('申请已处理，请刷新列表。');
            if (decision === 'approved') {
                const currentGrants = await rows(database, 'roleGrants', { userId: initial.userId, organizationId });
                if (currentGrants.some((grant) => (grant.role === 'admin' || grant.role === 'super_admin') && effective(grant, timestamp.slice(0, 10))))
                    throw new Error('申请人已拥有管理权限，请刷新申请列表。');
            }
            return database.runTransaction(async (transaction) => {
                const ref = transaction.collection('managerApplications').doc(id(applicationId));
                const application = (await ref.get()).data;
                if (!application || application.organizationId !== organizationId)
                    throw new Error('申请不存在。');
                if (application.status !== 'pending')
                    throw new Error('申请已处理，请刷新列表。');
                if (decision === 'approved') {
                    const grantId = `admin-grant__${organizationId}__${application.userId}`;
                    const grantRef = transaction.collection('roleGrants').doc(id(grantId));
                    const existingGrant = (await grantRef.get()).data;
                    if (existingGrant && effective(existingGrant, timestamp.slice(0, 10)))
                        throw new Error('申请人已拥有管理权限，请刷新申请列表。');
                    await grantRef.set({ data: {
                            id: grantId, userId: application.userId, organizationId, role: 'admin', status: 'active',
                            applicantName: application.applicantName,
                            effectiveFrom: timestamp.slice(0, 10), permissionCodes: permissions,
                            createdAt: timestamp, updatedAt: timestamp, createdBy: reviewerId,
                        } });
                }
                const updates = { status: decision, reviewerId, reviewedAt: timestamp, updatedAt: timestamp, ...(decision === 'approved' ? { permissionCodes: permissions } : {}) };
                await ref.update({ data: updates });
                await transaction.collection('auditLogs').doc(id(`manager-application-review-${applicationId}`)).set({ data: {
                        id: `manager-application-review-${applicationId}`, organizationId, actorId: reviewerId,
                        subjectId: application.userId, targetType: 'managerApplication', targetId: applicationId,
                        action: `manager_application.${decision}`,
                        createdAt: timestamp, updatedAt: timestamp, createdBy: reviewerId,
                    } });
                return { ...application, ...updates };
            });
        },
    };
}
async function requireSuperAdministrator(database, userId, organizationId, at) {
    const grants = await rows(database, 'roleGrants', { userId, organizationId });
    if (!grants.some((grant) => grant.role === 'super_admin' && effective(grant, at.toISOString().slice(0, 10))))
        throw new Error('只有当前组织的超级管理员可以审核管理员申请。');
}
