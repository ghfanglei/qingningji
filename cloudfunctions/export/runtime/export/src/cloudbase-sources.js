"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createCloudBaseManagerExportSources = createCloudBaseManagerExportSources;
const PAGE_SIZE = 100;
async function listRecords(database, collectionName, filters) {
    const records = [];
    for (let offset = 0;; offset += PAGE_SIZE) {
        const page = await database.collection(collectionName).where(filters).skip(offset).limit(PAGE_SIZE).get();
        records.push(...page.data);
        if (page.data.length < PAGE_SIZE)
            return records;
    }
}
function stringArray(value) {
    return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}
function recordId(record) {
    return String(record.id ?? record._id ?? '');
}
function createCloudBaseManagerExportSources({ database }) {
    return {
        async listMembers(scope) {
            return (await listRecords(database, 'memberProfiles', scope)).map((record) => ({
                id: recordId(record),
                name: String(record.name ?? ''),
                memberNo: String(record.memberNo ?? ''),
                groups: stringArray(record.groups),
            }));
        },
        async listTasks(scope) {
            return (await listRecords(database, 'tasks', scope)).map((record) => ({
                id: recordId(record),
                ...(typeof record.name === 'string' ? { name: record.name } : {}),
                dueAt: String(record.dueAt ?? ''),
                allowLate: record.allowLate === true,
                participantIds: stringArray(record.participantIds),
                ...(typeof record.fileTypes === 'string' ? { fileTypes: record.fileTypes } : {}),
                ...(typeof record.maxFileSizeMb === 'number' ? { maxFileSizeMb: record.maxFileSizeMb } : {}),
            }));
        },
        async listSubmissions(scope) {
            return (await listRecords(database, 'taskSubmissions', scope)).map((record) => ({
                id: recordId(record),
                taskId: String(record.taskId ?? ''),
                memberProfileId: String(record.memberProfileId ?? ''),
                version: Number(record.version ?? 0),
                status: String(record.status ?? ''),
                submittedAt: String(record.submittedAt ?? ''),
                ...(typeof record.score === 'number' ? { score: record.score } : {}),
                ...(typeof record.memberVisibleFeedback === 'string' ? { memberVisibleFeedback: record.memberVisibleFeedback } : {}),
                fileIds: stringArray(record.fileIds),
            }));
        },
        async listAttendance(scope, activityId) {
            return (await listRecords(database, 'attendanceRecords', { ...scope, activityId })).map((record) => ({
                id: recordId(record),
                activityName: String(record.activityName ?? ''),
                activityDate: String(record.activityDate ?? ''),
                location: String(record.location ?? ''),
                groupName: String(record.groupName ?? ''),
                memberName: String(record.memberName ?? ''),
                memberNo: String(record.memberNo ?? ''),
                unit: String(record.unit ?? ''),
                participantType: record.participantType === 'guest' ? 'guest' : 'member',
                status: String(record.status ?? ''),
                ...(typeof record.checkedAt === 'string' ? { checkedAt: record.checkedAt } : {}),
                ...(typeof record.method === 'string' ? { method: record.method } : {}),
            }));
        },
    };
}
