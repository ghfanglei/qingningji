import test from 'node:test';
import assert from 'node:assert/strict';
import { createDeviceManagerCommandHandler } from '../src/manager-command-handler.ts';
import { createDeviceService, createInMemoryDeviceRepository } from '../src/index.ts';

const grants = [{ userId: 'super-a', organizationId: 'org-1', role: 'super_admin', status: 'active' }, { userId: 'admin-a', organizationId: 'org-1', role: 'admin', status: 'active' }];

test('only super administrators can register, while administrators can bind', async () => {
  const handler = createDeviceManagerCommandHandler({ service: createDeviceService(createInMemoryDeviceRepository()) });
  await assert.rejects(() => handler.handle({ context: { userId: 'admin-a', organizationId: 'org-1', grants }, command: 'device.register', input: { id: 'd-1', name: '信标', serial: 'QN-1' } }), /super administrator/i);
  await handler.handle({ context: { userId: 'super-a', organizationId: 'org-1', grants }, command: 'device.register', input: { id: 'd-1', name: '信标', serial: 'QN-1' } });
  const bound = await handler.handle({ context: { userId: 'admin-a', organizationId: 'org-1', grants }, command: 'device.bind', input: { deviceId: 'd-1', managerId: 'admin-a' } });
  assert.equal(bound.boundManagerId, 'admin-a');
});

test('members cannot access device management commands', async () => {
  const handler = createDeviceManagerCommandHandler({ service: createDeviceService(createInMemoryDeviceRepository()) });
  await assert.rejects(() => handler.handle({ context: { userId: 'member-a', organizationId: 'org-1', grants: [{ userId: 'member-a', organizationId: 'org-1', role: 'member', status: 'active' }] }, command: 'device.list', input: {} }), /administrator/i);
});
