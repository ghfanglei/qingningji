"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createInMemoryAttendanceRepository = createInMemoryAttendanceRepository;
function cloneActivity(activity) {
    return { ...activity };
}
function cloneRecord(record) {
    return { ...record };
}
function attendanceRecord(activity, participant) {
    return {
        id: `${activity.id}:${participant.memberProfileId}`,
        activityId: activity.id,
        organizationId: activity.organizationId,
        managerId: activity.managerId,
        activityName: activity.name,
        activityDate: activity.startAt.slice(0, 10),
        location: activity.location,
        groupName: participant.groupName || activity.groupName,
        memberProfileId: participant.memberProfileId,
        memberName: participant.memberName,
        memberNo: participant.memberNo,
        status: 'pending',
    };
}
function refreshRecord(activity, record) {
    return {
        ...record,
        organizationId: activity.organizationId,
        managerId: activity.managerId,
        activityName: activity.name,
        activityDate: activity.startAt.slice(0, 10),
        location: activity.location,
    };
}
function createInMemoryAttendanceRepository() {
    const activities = new Map();
    const records = new Map();
    return {
        async publishRosterActivity({ activity, participants }) {
            const existing = activities.get(activity.id);
            if (existing && (existing.organizationId !== activity.organizationId || existing.managerId !== activity.managerId)) {
                throw new Error('An activity cannot move to another administrator workspace.');
            }
            activities.set(activity.id, cloneActivity(activity));
            const current = [...records.values()].filter((record) => record.activityId === activity.id);
            const byMember = new Map(current.filter((record) => record.memberProfileId).map((record) => [record.memberProfileId, record]));
            const participantIds = new Set(participants.map((participant) => participant.memberProfileId));
            for (const [id, record] of records) {
                if (record.activityId !== activity.id)
                    continue;
                const isUnusedPendingRoster = record.participantType !== 'guest'
                    && record.status === 'pending'
                    && !participantIds.has(record.memberProfileId);
                if (isUnusedPendingRoster)
                    records.delete(id);
                else
                    records.set(id, refreshRecord(activity, record));
            }
            for (const participant of participants) {
                const existingRecord = byMember.get(participant.memberProfileId);
                const snapshot = existingRecord
                    ? refreshRecord(activity, { ...existingRecord, groupName: participant.groupName || activity.groupName, memberName: participant.memberName, memberNo: participant.memberNo })
                    : attendanceRecord(activity, participant);
                records.set(snapshot.id, cloneRecord(snapshot));
            }
            const snapshots = [...records.values()].filter((record) => record.activityId === activity.id);
            return { activity: cloneActivity(activity), records: snapshots.map(cloneRecord) };
        },
        async listActivities(scope) {
            return [...activities.values()]
                .filter((activity) => activity.organizationId === scope.organizationId && activity.managerId === scope.managerId)
                .map(cloneActivity);
        },
        async findActivity(input) {
            const activity = activities.get(input.activityId);
            return activity && activity.organizationId === input.organizationId && activity.managerId === input.managerId
                ? cloneActivity(activity)
                : undefined;
        },
        async findPublicActivity(input) {
            const activity = activities.get(input.activityId);
            return activity && activity.organizationId === input.organizationId ? cloneActivity(activity) : undefined;
        },
        async deleteActivity(input) {
            const activity = activities.get(input.activityId);
            if (!activity || activity.organizationId !== input.organizationId || activity.managerId !== input.managerId)
                return false;
            activities.delete(input.activityId);
            for (const [id, record] of records) {
                if (record.organizationId === input.organizationId && record.managerId === input.managerId && record.activityId === input.activityId)
                    records.delete(id);
            }
            return true;
        },
        async listAttendanceRecords(input) {
            return [...records.values()]
                .filter((record) => record.organizationId === input.organizationId && record.managerId === input.managerId && record.activityId === input.activityId)
                .map(cloneRecord);
        },
    };
}
