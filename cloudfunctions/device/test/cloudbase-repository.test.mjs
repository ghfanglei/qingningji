import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudBaseDeviceRepository } from '../src/cloudbase-repository.ts';
import { createDeviceService } from '../src/index.ts';

function fakeDatabase() {
  const records = new Map();
  const collection = { where(filters) { const query = { skip() { return query; }, limit() { return query; }, async get() { return { data: [...records.values()].filter((item) => Object.entries(filters).every(([key, value]) => item[key] === value)) }; } }; return query; }, doc(id) { return { async set({ data }) { records.set(id, { ...data, _id: id }); } }; } };
  return { collection: () => collection };
}

test('persists and scopes devices through the CloudBase adapter', async () => {
  const repository = createCloudBaseDeviceRepository({ database: fakeDatabase() });
  await repository.save({ organizationId: 'org-1', id: 'd-1', name: '信标', serial: 'QN-1', uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 1, status: 'active' });
  await repository.save({ organizationId: 'org-2', id: 'd-2', name: '其他', serial: 'QN-2', uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 2, status: 'active' });
  assert.deepEqual((await repository.list({ organizationId: 'org-1' })).map((item) => item.id), ['d-1']);
  assert.equal((await repository.get({ organizationId: 'org-1', deviceId: 'd-1' })).serial, 'QN-1');
});

test('prevents duplicate iBeacon identities through the CloudBase adapter', async () => {
  const service = createDeviceService(createCloudBaseDeviceRepository({ database: fakeDatabase() }));
  const scope = { organizationId: 'org-1' };
  const beacon = { uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 1 };
  await service.register(scope, { id: 'd-1', name: '信标 1', serial: 'QN-1', ...beacon });
  await assert.rejects(() => service.register(scope, { id: 'd-2', name: '信标 2', serial: 'QN-2', ...beacon }), /iBeacon identity is already registered/i);
});
