"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createInMemoryDeviceRepository = void 0;
exports.createDeviceService = createDeviceService;
function createDeviceService(repository) {
    function beaconNumber(value, name) {
        if (!Number.isInteger(value) || value < 0 || value > 65535)
            throw new Error(`iBeacon ${name} must be an integer from 0 to 65535.`);
        return value;
    }
    return {
        async register(scope, input) {
            const uuid = input.uuid.trim().toUpperCase();
            if (!/^[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}$/.test(uuid))
                throw new Error('iBeacon UUID is invalid.');
            const device = { ...scope, id: input.id, name: input.name.trim(), serial: input.serial.trim(), uuid, major: beaconNumber(input.major, 'major'), minor: beaconNumber(input.minor, 'minor'), status: 'active' };
            if (!device.name || !device.serial)
                throw new Error('Device name and serial are required.');
            const existing = await repository.list(scope);
            if (existing.some((item) => item.id !== device.id && item.serial === device.serial))
                throw new Error('Device serial is already registered.');
            if (existing.some((item) => item.id !== device.id && item.uuid === device.uuid && item.major === device.major && item.minor === device.minor))
                throw new Error('iBeacon identity is already registered.');
            return repository.save(device);
        },
        async bind(scope, deviceId, managerId) {
            const device = await repository.get({ ...scope, deviceId });
            if (!device)
                throw new Error('Device not found.');
            return repository.save({ ...device, ...(managerId?.trim() ? { boundManagerId: managerId.trim() } : { boundManagerId: undefined }) });
        },
        list(scope) { return repository.list(scope); },
    };
}
var repository_ts_1 = require("./repository.js");
Object.defineProperty(exports, "createInMemoryDeviceRepository", { enumerable: true, get: function () { return repository_ts_1.createInMemoryDeviceRepository; } });
