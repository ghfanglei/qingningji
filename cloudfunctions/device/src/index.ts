import type { DeviceRepository, DeviceScope, StoredDevice } from './repository.ts';

export function createDeviceService(repository: DeviceRepository) {
  return {
    async register(scope: DeviceScope, input: { id: string; name: string; serial: string }) {
      const device: StoredDevice = { ...scope, id: input.id, name: input.name.trim(), serial: input.serial.trim(), status: 'active' };
      if (!device.name || !device.serial) throw new Error('Device name and serial are required.');
      return repository.save(device);
    },
    async bind(scope: DeviceScope, deviceId: string, managerId: string | undefined) {
      const device = await repository.get({ ...scope, deviceId });
      if (!device) throw new Error('Device not found.');
      return repository.save({ ...device, ...(managerId?.trim() ? { boundManagerId: managerId.trim() } : { boundManagerId: undefined }) });
    },
    list(scope: DeviceScope) { return repository.list(scope); },
  };
}

export type { DeviceRepository, DeviceScope, StoredDevice } from './repository.ts';
export { createInMemoryDeviceRepository } from './repository.ts';
