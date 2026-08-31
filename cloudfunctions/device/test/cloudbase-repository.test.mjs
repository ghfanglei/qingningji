import test from 'node:test';
import assert from 'node:assert/strict';
import { createCloudBaseDeviceRepository } from '../src/cloudbase-repository.ts';

function fakeDatabase() {
  const records = new Map();
  const collection = { where(filters) { const query = { skip() { return query; }, limit() { return query; }, async get() { return { data: [...records.values()].filter((item) => Object.entries(filters).every(([key, value]) => item[key] === value)) }; } }; return query; }, doc(id) { return { async set({ data }) { records.set(id, { ...data, _id: id }); } }; } };
  return { collection: () => collection };
}

test('persists and scopes devices through the CloudBase adapter', async () => {
  const repository = createCloudBaseDeviceRepository({ database: fakeDatabase() });
  await repository.save({ organizationId: 'org-1', id: 'd-1', name: '信标', serial: 'QN-1', status: 'active' });
  await repository.save({ organizationId: 'org-2', id: 'd-2', name: '其他', serial: 'QN-2', status: 'active' });
  assert.deepEqual((await repository.list({ organizationId: 'org-1' })).map((item) => item.id), ['d-1']);
  assert.equal((await repository.get({ organizationId: 'org-1', deviceId: 'd-1' })).serial, 'QN-1');
});
