"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAttendanceCloudFunction = createAttendanceCloudFunction;
const cloudbase_context_resolver_ts_1 = require("./cloudbase-context-resolver.js");
const cloudbase_repository_ts_1 = require("./cloudbase-repository.js");
const persistent_manager_command_handler_ts_1 = require("./persistent-manager-command-handler.js");
const persistent_service_ts_1 = require("./persistent-service.js");
const participant_entry_ts_1 = require("./participant-entry.js");
const beacon_activity_resolver_ts_1 = require("./beacon-activity-resolver.js");
function commandFrom(event) {
    if (typeof event.command !== 'string' || !event.command)
        throw new Error('Attendance command is required.');
    return event.command;
}
function inputFrom(event) {
    const reserved = new Set(['command', 'input', 'openId', 'organizationId', 'managerId']);
    const flatInput = Object.fromEntries(Object.entries(event).filter(([key]) => !reserved.has(key)));
    if (event.input === undefined)
        return flatInput;
    if (!event.input || typeof event.input !== 'object' || Array.isArray(event.input))
        throw new Error('Attendance command input must be an object.');
    return { ...flatInput, ...event.input };
}
function createAttendanceCloudFunction({ cloud, now = () => new Date(), }) {
    cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
    const database = cloud.database();
    const repository = (0, cloudbase_repository_ts_1.createCloudBaseAttendanceRepository)({ database, now });
    const service = (0, persistent_service_ts_1.createPersistentAttendanceService)({ repository });
    const participantEntry = (0, participant_entry_ts_1.createAttendanceParticipantEntry)({ database, now });
    const handler = (0, persistent_manager_command_handler_ts_1.createAttendanceManagerCommandHandler)({ service, now });
    const resolveContext = (0, cloudbase_context_resolver_ts_1.createCloudBaseAttendanceContextResolver)({ database, now });
    const beaconActivity = (0, beacon_activity_resolver_ts_1.createBeaconActivityResolver)({ database, now });
    return async function main(event) {
        const openId = cloud.getWXContext().OPENID;
        if (!openId)
            throw new Error('A trusted WeChat identity is required.');
        const command = commandFrom(event);
        const input = inputFrom(event);
        const organizationId = typeof event.organizationId === 'string' && event.organizationId ? event.organizationId : undefined;
        if (command === 'attendance.beacon-discovery-config')
            return beaconActivity.discoveryConfig();
        if (command === 'attendance.resolve-beacon')
            return beaconActivity.resolve(input);
        if (command === 'attendance.entry-context') {
            const activityId = typeof input.activityId === 'string' && input.activityId.trim() ? input.activityId.trim() : undefined;
            if (!organizationId || !activityId)
                throw new Error('Organization and activity are required.');
            const activity = await repository.findPublicActivity({ organizationId, activityId });
            if (!activity)
                throw new Error('Activity was not found.');
            return {
                organizationId: activity.organizationId,
                activityId: activity.id,
                name: activity.name,
                startAt: activity.startAt,
                endAt: activity.endAt,
                location: activity.location,
                entryMode: activity.entryMode,
                status: activity.status,
            };
        }
        if (command === 'attendance.check-in') {
            if (!organizationId)
                throw new Error('Organization is required.');
            return participantEntry.checkIn({
                openId,
                organizationId,
                activityId: typeof input.activityId === 'string' ? input.activityId : '',
                name: typeof input.name === 'string' ? input.name : '',
                unit: typeof input.unit === 'string' ? input.unit : '',
                memberNo: typeof input.memberNo === 'string' ? input.memberNo : '',
                uuid: input.uuid,
                major: input.major,
                minor: input.minor,
            });
        }
        const context = await resolveContext(openId, organizationId);
        if (!context)
            throw new Error('An authorized administrator workspace is required.');
        return handler.handle({ context, command, input });
    };
}
