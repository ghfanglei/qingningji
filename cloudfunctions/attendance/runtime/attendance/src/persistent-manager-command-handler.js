"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createAttendanceManagerCommandHandler = createAttendanceManagerCommandHandler;
const authorize_ts_1 = require("../../_shared/src/authorize.js");
function requiredString(input, name) {
    const value = input[name];
    if (typeof value !== 'string' || !value.trim())
        throw new Error(`${name} is required.`);
    return value.trim();
}
function participantFrom(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value))
        throw new Error('participants are invalid.');
    const input = value;
    return {
        memberProfileId: requiredString(input, 'memberProfileId'),
        memberName: requiredString(input, 'memberName'),
        memberNo: requiredString(input, 'memberNo'),
        groupName: requiredString(input, 'groupName'),
    };
}
function activityFrom(input) {
    if (!Array.isArray(input.participants))
        throw new Error('participants are required.');
    return {
        id: requiredString(input, 'id'),
        name: requiredString(input, 'name'),
        startAt: requiredString(input, 'startAt'),
        endAt: requiredString(input, 'endAt'),
        location: requiredString(input, 'location'),
        groupName: requiredString(input, 'groupName'),
        entryMode: entryModeFrom(input.entryMode),
        ...(typeof input.deviceId === 'string' && input.deviceId.trim() ? { deviceId: input.deviceId.trim() } : {}),
        participants: input.participants.map(participantFrom),
    };
}
function entryModeFrom(value) {
    if (value === undefined || value === '')
        return undefined;
    if (value === 'roster' || value === 'self_registration' || value === 'guest')
        return value;
    throw new Error('entryMode is invalid.');
}
function createAttendanceManagerCommandHandler(options) {
    function authorizeManager(context, requiredPermission) {
        (0, authorize_ts_1.authorize)({
            userId: context.userId,
            organizationId: context.organizationId,
            on: options.now().toISOString().slice(0, 10),
            requiredPermission,
            grants: context.grants,
        });
    }
    return {
        async handle(request) {
            const scope = { organizationId: request.context.organizationId, managerId: request.context.userId };
            switch (request.command) {
                case 'activity.create':
                    authorizeManager(request.context, 'activity.manage');
                    return options.service.createRosterActivity({ scope, activity: activityFrom(request.input) });
                case 'activity.update': {
                    authorizeManager(request.context, 'activity.manage');
                    const activityId = requiredString(request.input, 'activityId');
                    return options.service.updateRosterActivity({ scope, activity: activityFrom({ ...request.input, id: activityId }) });
                }
                case 'activity.delete':
                    authorizeManager(request.context, 'activity.manage');
                    return options.service.deleteActivity(scope, requiredString(request.input, 'activityId'));
                case 'activity.list':
                    authorizeManager(request.context, 'activity.manage');
                    return options.service.listActivities(scope);
                case 'activity.attendance':
                    authorizeManager(request.context, 'attendance.manage');
                    return options.service.listAttendance(scope, requiredString(request.input, 'activityId'));
                default:
                    throw new Error('Attendance manager command is not supported.');
            }
        },
    };
}
