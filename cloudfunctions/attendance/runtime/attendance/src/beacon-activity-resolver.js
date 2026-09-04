"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createBeaconActivityResolver = createBeaconActivityResolver;
const PAGE_SIZE = 100;
function clean(value) {
    return typeof value === 'string' ? value.trim() : '';
}
function normalizedUuid(value) {
    return clean(value).toUpperCase();
}
async function list(database, collection, filters) {
    const result = [];
    for (let offset = 0;; offset += PAGE_SIZE) {
        const page = await database.collection(collection).where(filters).skip(offset).limit(PAGE_SIZE).get();
        result.push(...page.data);
        if (page.data.length < PAGE_SIZE)
            return result;
    }
}
function beaconFrom(input) {
    const uuid = normalizedUuid(input.uuid);
    const major = input.major;
    const minor = input.minor;
    if (!uuid
        || !Number.isInteger(major) || major < 0 || major > 65535
        || !Number.isInteger(minor) || minor < 0 || minor > 65535) {
        throw new Error('A complete beacon identity is required.');
    }
    return { uuid, major: major, minor: minor };
}
function publicActivity(activity) {
    return {
        organizationId: clean(activity.organizationId),
        activityId: clean(activity.id),
        name: clean(activity.name),
        startAt: clean(activity.startAt),
        endAt: clean(activity.endAt),
        location: clean(activity.location),
        entryMode: activity.entryMode === 'self_registration' || activity.entryMode === 'guest' ? activity.entryMode : 'roster',
        status: clean(activity.status),
    };
}
function createBeaconActivityResolver({ database, now = () => new Date() }) {
    return {
        async discoveryConfig() {
            const devices = await list(database, 'devices', { status: 'active' });
            const uuids = [...new Set(devices.map((device) => normalizedUuid(device.uuid)).filter(Boolean))].sort();
            return { uuids };
        },
        async resolve(rawInput) {
            const detected = beaconFrom(rawInput);
            const devices = (await list(database, 'devices', { status: 'active' })).filter((device) => (normalizedUuid(device.uuid) === detected.uuid
                && device.major === detected.major
                && device.minor === detected.minor));
            if (devices.length !== 1)
                throw new Error(devices.length ? 'Beacon device identity is ambiguous.' : 'Beacon device was not found.');
            const device = devices[0];
            const deviceId = clean(device.id) || clean(device._id);
            const organizationId = clean(device.organizationId);
            if (!deviceId || !organizationId)
                throw new Error('Beacon device is not assigned to an organization.');
            const timestamp = now().getTime();
            const activities = (await list(database, 'activities', { organizationId, deviceId })).filter((activity) => {
                const status = clean(activity.status);
                const startAt = Date.parse(clean(activity.startAt));
                const endAt = Date.parse(clean(activity.endAt));
                return (status === 'published' || status === 'in_progress')
                    && Number.isFinite(startAt) && Number.isFinite(endAt)
                    && startAt <= timestamp && timestamp <= endAt;
            });
            if (activities.length !== 1)
                throw new Error(activities.length ? 'More than one current activity uses this device.' : 'Current activity was not found.');
            return publicActivity(activities[0]);
        },
    };
}
