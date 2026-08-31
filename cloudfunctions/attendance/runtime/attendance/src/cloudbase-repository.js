"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCloudBaseAttendanceRepository = createCloudBaseAttendanceRepository;
const PAGE_SIZE = 100;
function documentId(...parts) {
    return parts.map((part) => encodeURIComponent(part)).join('__');
}
async function listRecords(collection, filters) {
    const records = [];
    for (let offset = 0;; offset += PAGE_SIZE) {
        const page = await collection.where(filters).skip(offset).limit(PAGE_SIZE).get();
        records.push(...page.data);
        if (page.data.length < PAGE_SIZE)
            return records;
    }
}
async function firstRecord(collection, filters) {
    return (await collection.where(filters).limit(1).get()).data[0];
}
function activityFrom(record) {
    return {
        id: String(record.id ?? ''),
        organizationId: String(record.organizationId ?? ''),
        managerId: String(record.managerId ?? ''),
        name: String(record.name ?? ''),
        startAt: String(record.startAt ?? ''),
        endAt: String(record.endAt ?? ''),
        location: String(record.location ?? ''),
        groupName: String(record.groupName ?? ''),
        ...(typeof record.deviceId === 'string' ? { deviceId: record.deviceId } : {}),
        status: record.status,
    };
}
function attendanceFrom(record) {
    return {
        id: String(record.id ?? ''),
        activityId: String(record.activityId ?? ''),
        organizationId: String(record.organizationId ?? ''),
        managerId: String(record.managerId ?? ''),
        activityName: String(record.activityName ?? ''),
        activityDate: String(record.activityDate ?? ''),
        location: String(record.location ?? ''),
        groupName: String(record.groupName ?? ''),
        memberProfileId: String(record.memberProfileId ?? ''),
        memberName: String(record.memberName ?? ''),
        memberNo: String(record.memberNo ?? ''),
        status: record.status,
        ...(typeof record.checkedAt === 'string' ? { checkedAt: record.checkedAt } : {}),
        ...(typeof record.method === 'string' ? { method: record.method } : {}),
    };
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
function createCloudBaseAttendanceRepository({ database, now = () => new Date() }) {
    return {
        async publishRosterActivity({ activity, participants }) {
            return database.runTransaction(async (transaction) => {
                const activities = transaction.collection('activities');
                const attendanceRecords = transaction.collection('attendanceRecords');
                const existing = await firstRecord(activities, { _id: documentId(activity.id) });
                if (existing && (existing.organizationId !== activity.organizationId || existing.managerId !== activity.managerId)) {
                    throw new Error('An activity cannot move to another administrator workspace.');
                }
                const timestamp = now().toISOString();
                await activities.doc(documentId(activity.id)).set({
                    data: {
                        ...activity,
                        createdAt: typeof existing?.createdAt === 'string' ? existing.createdAt : timestamp,
                        updatedAt: timestamp,
                        createdBy: activity.managerId,
                    },
                });
                for (const record of await listRecords(attendanceRecords, { activityId: activity.id })) {
                    await attendanceRecords.doc(String(record._id ?? documentId(String(record.id ?? '')))).remove();
                }
                const records = participants.map((participant) => attendanceRecord(activity, participant));
                for (const record of records) {
                    await attendanceRecords.doc(documentId(record.id)).set({ data: { ...record, createdAt: timestamp, updatedAt: timestamp, createdBy: activity.managerId } });
                }
                return { activity: activityFrom(activity), records: records.map((record) => attendanceFrom(record)) };
            });
        },
        async listActivities(scope) {
            return (await listRecords(database.collection('activities'), scope)).map(activityFrom).sort((left, right) => left.startAt.localeCompare(right.startAt) || left.id.localeCompare(right.id));
        },
        async findActivity(input) {
            const record = await firstRecord(database.collection('activities'), {
                id: input.activityId,
                organizationId: input.organizationId,
                managerId: input.managerId,
            });
            return record ? activityFrom(record) : undefined;
        },
        async deleteActivity(input) {
            return database.runTransaction(async (transaction) => {
                const activities = transaction.collection('activities');
                const attendanceRecords = transaction.collection('attendanceRecords');
                const activity = await firstRecord(activities, {
                    id: input.activityId,
                    organizationId: input.organizationId,
                    managerId: input.managerId,
                });
                if (!activity)
                    return false;
                await activities.doc(String(activity._id ?? documentId(input.activityId))).remove();
                const records = await listRecords(attendanceRecords, {
                    activityId: input.activityId,
                    organizationId: input.organizationId,
                    managerId: input.managerId,
                });
                for (const record of records) {
                    await attendanceRecords.doc(String(record._id ?? documentId(String(record.id ?? '')))).remove();
                }
                return true;
            });
        },
        async listAttendanceRecords(input) {
            return (await listRecords(database.collection('attendanceRecords'), input)).map(attendanceFrom).sort((left, right) => left.memberNo.localeCompare(right.memberNo) || left.id.localeCompare(right.id));
        },
    };
}
