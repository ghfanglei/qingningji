type RecordValue = Record<string, unknown>;
type Query = { where(filters: RecordValue): Query; skip(offset: number): Query; limit(size: number): Query; get(): Promise<{ data: RecordValue[] }> };
type Database = { collection(name: string): { where(filters: RecordValue): Query } };
type Grant = { userId: string; organizationId: string; role: 'super_admin' | 'admin' | 'member'; status: string };

async function list(database: Database, collectionName: string, filters: RecordValue) { const query = database.collection(collectionName).where(filters); return (await query.limit(100).get()).data; }
export function createDeviceContextResolver({ database }: { database: Database }) {
  return async (openId: string, organizationId?: string) => {
    const users = await list(database, 'users', { openId, status: 'active' });
    const user = users[0]; if (!user) return undefined;
    const userId = String(user.id || user._id || ''); if (!userId) return undefined;
    const grants = (await list(database, 'roleGrants', { userId, status: 'active' })).filter((item): item is Grant => (item.role === 'admin' || item.role === 'super_admin') && typeof item.organizationId === 'string' && (!organizationId || item.organizationId === organizationId));
    const selected = organizationId || String(grants[0]?.organizationId || ''); if (!selected || !grants.some((grant) => grant.organizationId === selected)) return undefined;
    return { userId, organizationId: selected, grants: grants.filter((grant) => grant.organizationId === selected) };
  };
}
