import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceService, createInMemoryDeviceRepository } from '../src/index.ts';

test('registers devices within an organization and prevents duplicate serials', async () => {
  const service = createDeviceService(createInMemoryDeviceRepository());
  const scope = { organizationId: 'org-1' };
  await service.register(scope, { id: 'device-1', name: '青柠信标 01', serial: 'QN-001', uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 1 });
  await assert.rejects(() => service.register(scope, { id: 'device-2', name: '重复', serial: 'QN-001', uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 2 }), /already registered/i);
  assert.equal((await service.list(scope)).length, 1);
});

test('normalizes iBeacon identifiers and prevents a duplicate tuple', async () => {
  const service = createDeviceService(createInMemoryDeviceRepository());
  const scope = { organizationId: 'org-1' };
  const device = await service.register(scope, { id: 'device-1', name: '信标 01', serial: 'QN-001', uuid: 'fda50693-a4e2-4fb1-afcf-c6eb07647825', major: 100, minor: 1 });
  assert.deepEqual({ uuid: device.uuid, major: device.major, minor: device.minor }, { uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 1 });
  await assert.rejects(
    () => service.register(scope, { id: 'device-2', name: '信标 02', serial: 'QN-002', uuid: device.uuid, major: 100, minor: 1 }),
    /iBeacon identity is already registered/i,
  );
});

test('rejects invalid iBeacon identifiers', async () => {
  const service = createDeviceService(createInMemoryDeviceRepository());
  const scope = { organizationId: 'org-1' };
  await assert.rejects(() => service.register(scope, { id: 'device-1', name: '信标', serial: 'QN-001', uuid: 'bad', major: 1, minor: 1 }), /UUID/i);
  await assert.rejects(() => service.register(scope, { id: 'device-1', name: '信标', serial: 'QN-001', uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 65536, minor: 1 }), /major/i);
});

test('binds and unbinds a device manager without changing organization ownership', async () => {
  const service = createDeviceService(createInMemoryDeviceRepository());
  const scope = { organizationId: 'org-1' };
  await service.register(scope, { id: 'device-1', name: '青柠信标 01', serial: 'QN-001', uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 1 });
  assert.equal((await service.bind(scope, 'device-1', 'admin-a')).boundManagerId, 'admin-a');
  assert.equal((await service.bind(scope, 'device-1', undefined)).boundManagerId, undefined);
  await assert.rejects(() => service.bind({ organizationId: 'org-2' }, 'device-1', 'admin-b'), /not found/i);
});
