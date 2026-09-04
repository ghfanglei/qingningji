"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPersistentAttendanceService = createPersistentAttendanceService;
function validDate(value) {
    return Number.isFinite(Date.parse(value));
}
function validateSchedule(input) {
    if (!validDate(input.startAt))
        throw new Error('Activity start time is invalid.');
    if (!validDate(input.endAt) || Date.parse(input.endAt) <= Date.parse(input.startAt)) {
        throw new Error('Activity end time must be later than the start time.');
    }
}
function validateParticipants(participants) {
    const seen = new Set();
    for (const participant of participants) {
        if (seen.has(participant.memberProfileId))
            throw new Error('Duplicate participant is not allowed.');
        seen.add(participant.memberProfileId);
    }
}
function createPersistentAttendanceService({ repository }) {
    return {
        async createRosterActivity(input) {
            validateSchedule(input.activity);
            validateParticipants(input.activity.participants);
            const activity = {
                id: input.activity.id,
                ...input.scope,
                name: input.activity.name,
                startAt: input.activity.startAt,
                endAt: input.activity.endAt,
                location: input.activity.location,
                groupName: input.activity.groupName,
                entryMode: input.activity.entryMode ?? 'roster',
                ...(input.activity.deviceId ? { deviceId: input.activity.deviceId } : {}),
                status: 'published',
            };
            return repository.publishRosterActivity({ activity, participants: input.activity.participants });
        },
        async updateRosterActivity(input) {
            const existing = await repository.findActivity({ ...input.scope, activityId: input.activity.id });
            if (!existing)
                throw new Error('Activity was not found in this administrator workspace.');
            validateSchedule(input.activity);
            validateParticipants(input.activity.participants);
            const updatedActivity = {
                ...existing,
                name: input.activity.name,
                startAt: input.activity.startAt,
                endAt: input.activity.endAt,
                location: input.activity.location,
                groupName: input.activity.groupName,
                entryMode: input.activity.entryMode ?? existing.entryMode,
                ...(input.activity.deviceId ? { deviceId: input.activity.deviceId } : {}),
            };
            if (!input.activity.deviceId)
                delete updatedActivity.deviceId;
            return repository.publishRosterActivity({
                activity: updatedActivity,
                participants: input.activity.participants,
            });
        },
        async deleteActivity(scope, activityId) {
            return { deleted: await repository.deleteActivity({ ...scope, activityId }) };
        },
        listActivities(scope) {
            return repository.listActivities(scope);
        },
        listAttendance(scope, activityId) {
            return repository.listAttendanceRecords({ ...scope, activityId });
        },
    };
}
