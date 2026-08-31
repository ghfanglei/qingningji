import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceService, createInMemoryDeviceRepository } from '../src/index.ts';

test('registers devices within an organization and prevents duplicate serials', async () => {
  const service = createDeviceService(createInMemoryDeviceRepository());
  const scope = { organizationId: 'org-1' };
  await service.register(scope, { id: 'device-1', name: '青柠信标 01', serial: 'QN-001' });
  await assert.rejects(() => service.register(scope, { id: 'device-2', name: '重复', serial: 'QN-001' }), /already registered/i);
  assert.equal((await service.list(scope)).length, 1);
});

test('binds and unbinds a device manager without changing organization ownership', async () => {
  const service = createDeviceService(createInMemoryDeviceRepository());
  const scope = { organizationId: 'org-1' };
  await service.register(scope, { id: 'device-1', name: '青柠信标 01', serial: 'QN-001' });
  assert.equal((await service.bind(scope, 'device-1', 'admin-a')).boundManagerId, 'admin-a');
  assert.equal((await service.bind(scope, 'device-1', undefined)).boundManagerId, undefined);
  await assert.rejects(() => service.bind({ organizationId: 'org-2' }, 'device-1', 'admin-b'), /not found/i);
});
