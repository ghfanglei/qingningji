export type ExportScope = { organizationId: string; managerId: string };
export type ExportKind = 'members' | 'tasks' | 'submissions';
export type ExportCell = string | number;
export type ExportColumn = { key: string; label: string };

type ExportMember = { name: string; memberNo: string; groups: string[] };
type ExportTask = {
  name?: string;
  dueAt: string;
  allowLate: boolean;
  fileTypes?: string;
  maxFileSizeMb?: number;
};
type ExportSubmission = {
  taskId: string;
  memberProfileId: string;
  version: number;
  status: string;
  submittedAt: string;
  score?: number;
  memberVisibleFeedback?: string;
  fileIds: string[];
};

export type ManagerExportSources = {
  listMembers(scope: ExportScope): Promise<ExportMember[]>;
  listTasks(scope: ExportScope): Promise<ExportTask[]>;
  listSubmissions(scope: ExportScope): Promise<ExportSubmission[]>;
};

type ManagerExportQueryOptions = { sources: ManagerExportSources; now: () => Date };

const columns = {
  members: [
    { key: 'name', label: '姓名' },
    { key: 'memberNo', label: '成员编号' },
    { key: 'groups', label: '所属群组' },
  ],
  tasks: [
    { key: 'name', label: '任务名称' },
    { key: 'dueAt', label: '截止时间' },
    { key: 'allowLate', label: '允许迟交' },
    { key: 'fileTypes', label: '文件格式' },
    { key: 'maxFileSizeMb', label: '单个文件上限（MB）' },
  ],
  submissions: [
    { key: 'taskId', label: '任务编号' },
    { key: 'memberProfileId', label: '成员编号' },
    { key: 'version', label: '提交版本' },
    { key: 'status', label: '提交状态' },
    { key: 'submittedAt', label: '提交时间' },
    { key: 'score', label: '评分' },
    { key: 'feedback', label: '评语' },
    { key: 'fileIds', label: '附件编号' },
  ],
} satisfies Record<ExportKind, ExportColumn[]>;

export function createManagerExportQueryService({ sources, now }: ManagerExportQueryOptions) {
  return {
    async query(input: { scope: ExportScope; kind: ExportKind }) {
      const generatedAt = now().toISOString();
      if (input.kind === 'members') {
        const members = await sources.listMembers(input.scope);
        return {
          kind: input.kind,
          generatedAt,
          columns: columns.members,
          rows: members.map((member) => ({ name: member.name, memberNo: member.memberNo, groups: member.groups.join('；') })),
        };
      }
      if (input.kind === 'tasks') {
        const tasks = await sources.listTasks(input.scope);
        return {
          kind: input.kind,
          generatedAt,
          columns: columns.tasks,
          rows: tasks.map((task) => ({
            name: task.name ?? '',
            dueAt: task.dueAt,
            allowLate: task.allowLate ? '允许' : '不允许',
            fileTypes: task.fileTypes ?? '',
            maxFileSizeMb: task.maxFileSizeMb ?? '',
          })),
        };
      }
      if (input.kind === 'submissions') {
        const submissions = await sources.listSubmissions(input.scope);
        return {
          kind: input.kind,
          generatedAt,
          columns: columns.submissions,
          rows: submissions.map((submission) => ({
            taskId: submission.taskId,
            memberProfileId: submission.memberProfileId,
            version: submission.version,
            status: submission.status,
            submittedAt: submission.submittedAt,
            score: submission.score ?? '',
            feedback: submission.memberVisibleFeedback ?? '',
            fileIds: submission.fileIds.join('；'),
          })),
        };
      }
      throw new Error('Export kind is not supported.');
    },
  };
}
