import type { AuthorizationGrant } from '../../_shared/src/authorize.ts';
import type { AttendanceCloudDatabase } from './cloudbase-repository.ts';

type CloudRecord = Record<string, unknown>;
const PAGE_SIZE = 100;

async function listRecords(database: AttendanceCloudDatabase, collectionName: string, filters: CloudRecord) {
  const records: CloudRecord[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await database.collection(collectionName).where(filters).skip(offset).limit(PAGE_SIZE).get();
    records.push(...page.data);
    if (page.data.length < PAGE_SIZE) return records;
  }
}

function stringList(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function recordId(record: CloudRecord) {
  return String(record.id ?? record._id ?? '');
}

function normalizeGrant(record: CloudRecord): AuthorizationGrant | undefined {
  if (record.role !== 'super_admin' && record.role !== 'admin' && record.role !== 'member') return undefined;
  if (record.status !== 'active' && record.status !== 'revoked') return undefined;
  const effectiveFrom = typeof record.effectiveFrom === 'string' ? record.effectiveFrom : record.startAt;
  const effectiveTo = typeof record.effectiveTo === 'string' ? record.effectiveTo : record.endAt;
  if (typeof record.userId !== 'string' || typeof record.organizationId !== 'string' || typeof effectiveFrom !== 'string') return undefined;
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

function isEffective(grant: AuthorizationGrant, on: string) {
  return grant.status === 'active' && grant.effectiveFrom <= on && (!grant.effectiveTo || on <= grant.effectiveTo);
}

export function createCloudBaseAttendanceContextResolver({
  database,
  now = () => new Date(),
}: {
  database: AttendanceCloudDatabase;
  now?: () => Date;
}) {
  return async function resolveContext(openId: string, organizationId?: string) {
    let users = await listRecords(database, 'users', { openId, status: 'active' });
    if (users.length === 0) users = await listRecords(database, 'users', { wechatIdentity: openId, status: 'active' });
    if (users.length === 0) return undefined;
    if (users.length > 1) throw new Error('The WeChat identity matches more than one platform account.');

    const userId = recordId(users[0]);
    if (!userId) return undefined;
    const on = now().toISOString().slice(0, 10);
    const grants = (await listRecords(database, 'roleGrants', { userId, status: 'active' }))
      .map(normalizeGrant)
      .filter((grant): grant is AuthorizationGrant => Boolean(grant) && isEffective(grant, on))
      .filter((grant) => grant.role === 'admin' || grant.role === 'super_admin')
      .filter((grant) => !organizationId || grant.organizationId === organizationId);
    const organizations = [...new Set(grants.map((grant) => grant.organizationId))];
    if (organizations.length === 0) return undefined;
    if (organizations.length > 1) throw new Error('An organization selection is required.');
    const selectedOrganizationId = organizations[0];
    return {
      userId,
      organizationId: selectedOrganizationId,
      grants: grants.filter((grant) => grant.organizationId === selectedOrganizationId),
    };
  };
}
