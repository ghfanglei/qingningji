"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCloudBaseDeviceRepository = createCloudBaseDeviceRepository;
const PAGE_SIZE = 100;
function idOf(value) { return encodeURIComponent(value); }
function fromRecord(record) { return { organizationId: String(record.organizationId || ''), id: String(record.id || record._id || ''), name: String(record.name || ''), serial: String(record.serial || ''), uuid: String(record.uuid || ''), major: Number(record.major), minor: Number(record.minor), ...(typeof record.boundManagerId === 'string' && record.boundManagerId ? { boundManagerId: record.boundManagerId } : {}), status: record.status === 'disabled' ? 'disabled' : 'active' }; }
async function listRecords(collection, filters) { const records = []; for (let offset = 0;; offset += PAGE_SIZE) {
    const page = await collection.where(filters).skip(offset).limit(PAGE_SIZE).get();
    records.push(...page.data);
    if (page.data.length < PAGE_SIZE)
        return records;
} }
function createCloudBaseDeviceRepository({ database }) {
    const collection = database.collection('devices');
    return {
        async save(device) { await collection.doc(idOf(device.id)).set({ data: { ...device, updatedAt: new Date().toISOString() } }); return { ...device }; },
        async get(scope) { const record = (await listRecords(collection, { organizationId: scope.organizationId, id: scope.deviceId }))[0]; return record ? fromRecord(record) : undefined; },
        async list(scope) { return (await listRecords(collection, { organizationId: scope.organizationId })).map(fromRecord).sort((a, b) => a.serial.localeCompare(b.serial)); },
    };
}
