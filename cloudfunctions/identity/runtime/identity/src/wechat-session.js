"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createWeChatSessionService = createWeChatSessionService;
const recordId = (value) => String(value.id ?? value._id);
const records = async (database, name, filter) => ((await database.collection(name).where(filter).limit(1000).get()).data ?? []);
function activeGrant(value, on) {
    const from = value.effectiveFrom ?? value.startAt;
    const to = value.effectiveTo ?? value.endAt;
    if (value.status !== 'active' || !['super_admin', 'admin', 'member'].includes(value.role) ||
        typeof from !== 'string' || from > on || (typeof to === 'string' && to < on))
        return undefined;
    return {
        role: value.role,
        status: 'active',
        effectiveFrom: from,
        ...(typeof to === 'string' ? { effectiveTo: to } : {}),
        permissionCodes: Array.isArray(value.permissionCodes) ? value.permissionCodes.filter((code) => typeof code === 'string') : [],
    };
}
function createWeChatSessionService({ database, now = () => new Date() }) {
    return {
        async signIn(openId) {
            if (!openId)
                throw new Error('A trusted WeChat identity is required.');
            let users = await records(database, 'users', { openId });
            if (users.length === 0)
                users = await records(database, 'users', { wechatIdentity: openId });
            if (users.length > 1)
                throw new Error('The WeChat identity matches more than one platform account.');
            let user = users[0];
            if (!user) {
                const timestamp = now().toISOString();
                user = { id: `wechat-user__${openId}`, openId, status: 'active', createdAt: timestamp, updatedAt: timestamp };
                await database.collection('users').doc(encodeURIComponent(user.id)).set({ data: user });
            }
            if (user.status !== 'active')
                throw new Error('This platform account is disabled.');
            const userId = recordId(user);
            const on = now().toISOString().slice(0, 10);
            const [profiles, rawGrants] = await Promise.all([
                records(database, 'memberProfiles', { userId }),
                records(database, 'roleGrants', { userId, status: 'active' }),
            ]);
            const activeProfiles = profiles.filter((profile) => profile.status !== 'archived');
            const organizationIds = new Set(activeProfiles.map((profile) => String(profile.organizationId)));
            for (const grant of rawGrants) {
                if (typeof grant.organizationId === 'string' && activeGrant(grant, on))
                    organizationIds.add(grant.organizationId);
            }
            const organizations = await Promise.all([...organizationIds].map(async (organizationId) => {
                const organizationProfiles = activeProfiles.filter((candidate) => candidate.organizationId === organizationId);
                const profile = organizationProfiles[0];
                const organization = (await database.collection('organizations').doc(encodeURIComponent(organizationId)).get()).data;
                return {
                    id: organizationId,
                    name: typeof organization?.name === 'string' ? organization.name : '',
                    ...(profile ? { memberProfileId: recordId(profile) } : {}),
                    memberName: String(profile?.name ?? ''),
                    memberNo: String(profile?.memberNo ?? ''),
                    personType: profile?.personType === 'student' || profile?.personType === 'employee' ? profile.personType : 'unspecified',
                    memberWorkspaces: organizationProfiles.map((candidate) => ({
                        memberProfileId: recordId(candidate), managerId: String(candidate.managerId ?? ''),
                        memberName: String(candidate.name ?? ''), memberNo: String(candidate.memberNo ?? ''),
                        groups: Array.isArray(candidate.groups) ? candidate.groups.filter((group) => typeof group === 'string') : [],
                        personType: candidate.personType === 'student' || candidate.personType === 'employee' ? candidate.personType : 'unspecified',
                    })),
                    grants: rawGrants.filter((grant) => grant.organizationId === organizationId)
                        .map((grant) => activeGrant(grant, on)).filter((grant) => Boolean(grant)),
                };
            }));
            return { userId, organizations };
        },
    };
}
