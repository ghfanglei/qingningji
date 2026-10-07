import type { DeviceRepository, DeviceScope, StoredDevice } from './repository.ts';

type RecordValue = Record<string, unknown>;
type Query = { where(filters: RecordValue): Query; skip(offset: number): Query; limit(size: number): Query; get(): Promise<{ data: RecordValue[] }> };
type Collection = { where(filters: RecordValue): Query; doc(id: string): { set(input: { data: RecordValue }): Promise<unknown> } };
export type DeviceCloudDatabase = { collection(name: string): Collection };

const PAGE_SIZE = 100;
function idOf(value: string) { return encodeURIComponent(value); }
function fromRecord(record: RecordValue): StoredDevice { return { organizationId: String(record.organizationId || ''), id: String(record.id || record._id || ''), name: String(record.name || ''), serial: String(record.serial || ''), uuid: String(record.uuid || ''), major: Number(record.major), minor: Number(record.minor), ...(typeof record.boundManagerId === 'string' && record.boundManagerId ? { boundManagerId: record.boundManagerId } : {}), status: record.status === 'disabled' ? 'disabled' : 'active' }; }
async function listRecords(collection: Collection, filters: RecordValue) { const records: RecordValue[] = []; for (let offset = 0; ; offset += PAGE_SIZE) { const page = await collection.where(filters).skip(offset).limit(PAGE_SIZE).get(); records.push(...page.data); if (page.data.length < PAGE_SIZE) return records; } }

export function createCloudBaseDeviceRepository({ database }: { database: DeviceCloudDatabase }): DeviceRepository {
  const collection = database.collection('devices');
  return {
    async save(device) { await collection.doc(idOf(device.id)).set({ data: { ...device, updatedAt: new Date().toISOString() } }); return { ...device }; },
    async get(scope) { const record = (await listRecords(collection, { organizationId: scope.organizationId, id: scope.deviceId }))[0]; return record ? fromRecord(record) : undefined; },
    async list(scope: DeviceScope) { return (await listRecords(collection, { organizationId: scope.organizationId })).map(fromRecord).sort((a, b) => a.serial.localeCompare(b.serial)); },
  };
}
