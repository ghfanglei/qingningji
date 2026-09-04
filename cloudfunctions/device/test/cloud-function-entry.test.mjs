import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceCloudFunction } from '../src/cloud-function-entry.ts';
import { createDeviceService, createInMemoryDeviceRepository } from '../src/index.ts';

test('cloud entry requires trusted identity and forwards authorized device commands', async () => {
  let initialized = false;
  const cloud = { DYNAMIC_CURRENT_ENV: 'env', init() { initialized = true; }, getWXContext() { return { OPENID: 'wx-super' }; } };
  const main = createDeviceCloudFunction({ cloud, service: createDeviceService(createInMemoryDeviceRepository()), resolveContext: async () => ({ userId: 'super-a', organizationId: 'org-1', grants: [{ userId: 'super-a', organizationId: 'org-1', role: 'super_admin', status: 'active' }] }) });
  assert.equal(initialized, true);
  const device = await main({ command: 'device.register', input: { id: 'd-1', name: '信标', serial: 'QN-1', uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 1 } });
  assert.equal(device.serial, 'QN-1');
});

test('cloud entry rejects anonymous calls', async () => {
  const cloud = { init() {}, getWXContext() { return {}; } };
  const main = createDeviceCloudFunction({ cloud, service: createDeviceService(createInMemoryDeviceRepository()), resolveContext: async () => undefined });
  await assert.rejects(() => main({ command: 'device.list' }), /trusted WeChat identity/i);
});
