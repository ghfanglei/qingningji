"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createInMemoryDeviceRepository = createInMemoryDeviceRepository;
function clone(device) { return { ...device }; }
function createInMemoryDeviceRepository() {
    const devices = new Map();
    return {
        async save(device) {
            const existing = devices.get(device.id);
            if (existing && existing.organizationId !== device.organizationId)
                throw new Error('A device cannot move to another organization.');
            const duplicate = [...devices.values()].find((item) => item.serial === device.serial && item.id !== device.id);
            if (duplicate)
                throw new Error('Device serial is already registered.');
            const duplicateBeacon = [...devices.values()].find((item) => item.organizationId === device.organizationId && item.uuid === device.uuid && item.major === device.major && item.minor === device.minor && item.id !== device.id);
            if (duplicateBeacon)
                throw new Error('iBeacon identity is already registered.');
            devices.set(device.id, clone(device));
            return clone(device);
        },
        async get(scope) {
            const device = devices.get(scope.deviceId);
            return device && device.organizationId === scope.organizationId ? clone(device) : undefined;
        },
        async list(scope) { return [...devices.values()].filter((device) => device.organizationId === scope.organizationId).map(clone); },
    };
}
