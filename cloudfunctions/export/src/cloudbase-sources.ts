import type { ExportScope, ManagerExportSources } from './manager-query.ts';

type CloudRecord = Record<string, unknown>;
type CloudQuery = {
  where(filters: CloudRecord): CloudQuery;
  skip(offset: number): CloudQuery;
  limit(pageSize: number): CloudQuery;
  get(): Promise<{ data: CloudRecord[] }>;
};
type CloudCollection = { where(filters: CloudRecord): CloudQuery };

export type ExportCloudDatabase = { collection(name: string): CloudCollection };

const PAGE_SIZE = 100;

async function listRecords(database: ExportCloudDatabase, collectionName: string, filters: CloudRecord) {
  const records: CloudRecord[] = [];
  for (let offset = 0; ; offset += PAGE_SIZE) {
    const page = await database.collection(collectionName).where(filters).skip(offset).limit(PAGE_SIZE).get();
    records.push(...page.data);
    if (page.data.length < PAGE_SIZE) return records;
  }
}

function stringArray(value: unknown) {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function recordId(record: CloudRecord) {
  return String(record.id ?? record._id ?? '');
}

export function createCloudBaseManagerExportSources({ database }: { database: ExportCloudDatabase }): ManagerExportSources {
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
