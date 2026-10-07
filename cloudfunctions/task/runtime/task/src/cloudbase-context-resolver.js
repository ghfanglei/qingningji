"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCloudBaseTaskContextResolver = createCloudBaseTaskContextResolver;
const PAGE_SIZE = 100;
async function listRecords(database, collectionName, filters) {
    const records = [];
    for (let offset = 0;; offset += PAGE_SIZE) {
        const page = await database.collection(collectionName).where(filters).skip(offset).limit(PAGE_SIZE).get();
        records.push(...page.data);
        if (page.data.length < PAGE_SIZE)
            return records;
    }
}
function stringList(value) {
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}
function normalizeGrant(record) {
    if (record.role !== 'super_admin' && record.role !== 'admin' && record.role !== 'member')
        return undefined;
    if (record.status !== 'active' && record.status !== 'revoked')
        return undefined;
    const effectiveFrom = typeof record.effectiveFrom === 'string' ? record.effectiveFrom : record.startAt;
    const effectiveTo = typeof record.effectiveTo === 'string' ? record.effectiveTo : record.endAt;
    if (typeof record.userId !== 'string' || typeof record.organizationId !== 'string' || typeof effectiveFrom !== 'string')
        return undefined;
    return {
        userId: record.userId,
        organizationId: record.organizationId,
        role: record.role,
        status: record.status,
        effectiveFrom,
        ...(typeof effectiveTo === 'string' ? { effectiveTo } : {}),
        permissionCodes: stringList(record.permissionCodes).length > 0
            ? stringList(record.permissionCodes)
            : stringList(record.moduleCodes),
        ...(stringList(record.groupIds).length > 0 ? { groupIds: stringList(record.groupIds) } : {}),
    };
}
function isEffective(grant, on) {
    return grant.status === 'active' && grant.effectiveFrom <= on && (!grant.effectiveTo || on <= grant.effectiveTo);
}
function recordId(record) {
    if (typeof record.id === 'string')
        return record.id;
    return typeof record._id === 'string' ? record._id : '';
}
function createCloudBaseTaskContextResolver({ database, now = () => new Date(), }) {
    return async function resolveContext(openId, selection) {
        let users = await listRecords(database, 'users', { openId, status: 'active' });
        if (users.length === 0)
            users = await listRecords(database, 'users', { wechatIdentity: openId, status: 'active' });
        if (users.length === 0)
            return undefined;
        if (users.length > 1)
            throw new Error('The WeChat identity matches more than one platform account.');
        const userId = recordId(users[0]);
        if (!userId)
            return undefined;
        const on = now().toISOString().slice(0, 10);
        const grants = (await listRecords(database, 'roleGrants', { userId, status: 'active' }))
            .map(normalizeGrant)
            .filter((grant) => Boolean(grant) && isEffective(grant, on));
        const selectedGrants = selection.organizationId
            ? grants.filter((grant) => grant.organizationId === selection.organizationId)
            : grants;
        if (selectedGrants.length === 0)
            return undefined;
        const managerGrants = selectedGrants.filter((grant) => grant.role === 'admin' || grant.role === 'super_admin');
        if (!selection.managerId || selection.managerId === userId) {
            const managerOrganizations = [...new Set(managerGrants.map((grant) => grant.organizationId))];
            if (managerOrganizations.length > 1 && !selection.organizationId)
                throw new Error('An organization selection is required.');
            if (managerOrganizations.length === 1) {
                const organizationId = managerOrganizations[0];
                return {
                    kind: 'manager',
                    userId,
                    organizationId,
                    grants: selectedGrants.filter((grant) => grant.organizationId === organizationId),
                };
            }
        }
        const profiles = (await listRecords(database, 'memberProfiles', { userId }))
            .filter((profile) => profile.status !== 'archived')
            .filter((profile) => !selection.organizationId || profile.organizationId === selection.organizationId)
            .filter((profile) => !selection.managerId || profile.managerId === selection.managerId)
            .filter((profile) => selectedGrants.some((grant) => grant.organizationId === profile.organizationId));
        if (profiles.length === 0)
            return undefined;
        if (profiles.length > 1)
            throw new Error('A member workspace selection is required.');
        const profile = profiles[0];
        const organizationId = String(profile.organizationId);
        const memberProfileId = recordId(profile);
        if (!memberProfileId)
            return undefined;
        return {
            kind: 'member',
            userId,
            organizationId,
            memberProfileId,
            grants: selectedGrants.filter((grant) => grant.organizationId === organizationId),
        };
    };
}
