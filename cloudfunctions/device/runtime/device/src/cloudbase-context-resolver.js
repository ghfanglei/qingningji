"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createDeviceContextResolver = createDeviceContextResolver;
async function list(database, collectionName, filters) { const query = database.collection(collectionName).where(filters); return (await query.limit(100).get()).data; }
function createDeviceContextResolver({ database }) {
    return async (openId, organizationId) => {
        const users = await list(database, 'users', { openId, status: 'active' });
        const user = users[0];
        if (!user)
            return undefined;
        const userId = String(user.id || user._id || '');
        if (!userId)
            return undefined;
        const grants = (await list(database, 'roleGrants', { userId, status: 'active' })).filter((item) => (item.role === 'admin' || item.role === 'super_admin') && typeof item.organizationId === 'string' && (!organizationId || item.organizationId === organizationId));
        const selected = organizationId || String(grants[0]?.organizationId || '');
        if (!selected || !grants.some((grant) => grant.organizationId === selected))
            return undefined;
        return { userId, organizationId: selected, grants: grants.filter((grant) => grant.organizationId === selected) };
    };
}
