import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceManagerCommandHandler } from '../src/manager-command-handler.ts';
import { createDeviceService, createInMemoryDeviceRepository } from '../src/index.ts';

const grants = [{ userId: 'super-a', organizationId: 'org-1', role: 'super_admin', status: 'active' }, { userId: 'admin-a', organizationId: 'org-1', role: 'admin', status: 'active' }];

test('only super administrators can register, while administrators can bind', async () => {
  const handler = createDeviceManagerCommandHandler({ service: createDeviceService(createInMemoryDeviceRepository()) });
  const deviceInput = { id: 'd-1', name: '信标', serial: 'QN-1', uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825', major: 100, minor: 1 };
  await assert.rejects(() => handler.handle({ context: { userId: 'admin-a', organizationId: 'org-1', grants }, command: 'device.register', input: deviceInput }), /super administrator/i);
  const registered = await handler.handle({ context: { userId: 'super-a', organizationId: 'org-1', grants }, command: 'device.register', input: deviceInput });
  assert.equal(registered.uuid, deviceInput.uuid);
  const bound = await handler.handle({ context: { userId: 'admin-a', organizationId: 'org-1', grants }, command: 'device.bind', input: { deviceId: 'd-1', managerId: 'admin-a' } });
  assert.equal(bound.boundManagerId, 'admin-a');
});

test('members cannot access device management commands', async () => {
  const handler = createDeviceManagerCommandHandler({ service: createDeviceService(createInMemoryDeviceRepository()) });
  await assert.rejects(() => handler.handle({ context: { userId: 'member-a', organizationId: 'org-1', grants: [{ userId: 'member-a', organizationId: 'org-1', role: 'member', status: 'active' }] }, command: 'device.list', input: {} }), /administrator/i);
});
