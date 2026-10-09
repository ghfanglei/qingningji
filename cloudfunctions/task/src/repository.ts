export type TaskScope = { organizationId: string; managerId: string };

export type TaskChanges = Partial<Pick<StoredTask,
  'name' | 'description' | 'guidance' | 'fileTypes' | 'maxFileSizeMb' | 'dueAt' | 'lateDueAt' | 'allowLate' | 'onTimeCoefficient' | 'lateCoefficient' | 'participantIds' | 'targetGroups' | 'groupParticipantIds' | 'attachmentFileIds' | 'attachmentFileNames'
>>;

export type StoredTask = {
  id: string;
  organizationId: string;
  managerId: string;
  name?: string;
  description?: string;
  guidance?: string;
  fileTypes?: string;
  maxFileSizeMb?: number;
  dueAt: string;
  createdAt?: string;
  lateDueAt?: string;
  allowLate: boolean;
  onTimeCoefficient?: number;
  lateCoefficient?: number;
  targetGroups?: string[];
  groupParticipantIds?: Record<string, string[]>;
  attachmentFileIds?: string[];
  attachmentFileNames?: string[];
  participantIds: string[];
};

export type SubmissionStatus = 'submitted' | 'late' | 'returned' | 'reviewed';

export type StoredTaskSubmission = {
  id: string;
  taskId: string;
  organizationId: string;
  managerId: string;
  memberProfileId: string;
  content: string;
  link?: string;
  fileIds: string[];
  version: number;
  late: boolean;
  submittedAt: string;
  status: SubmissionStatus;
  score?: number;
  rawScore?: number;
  scoreCoefficient?: number;
  memberVisibleFeedback?: string;
  reviewerUserId?: string;
  reviewedAt?: string;
};

type CreateSubmissionVersionInput = Pick<StoredTaskSubmission,
  'taskId' | 'memberProfileId' | 'content' | 'link' | 'fileIds' | 'late' | 'submittedAt' | 'status'
>;

type UpdateSubmissionInput = TaskScope & {
  submissionId: string;
  status: 'returned' | 'reviewed';
  score?: number;
  rawScore?: number;
  scoreCoefficient?: number;
  memberVisibleFeedback: string;
  reviewerUserId: string;
  reviewedAt: string;
};

export type TaskRepository = {
  saveTask(task: StoredTask): Promise<StoredTask>;
  getTask(taskId: string): Promise<StoredTask | undefined>;
  listTasksForMember(memberProfileId: string): Promise<StoredTask[]>;
  listTasksForManager(scope: TaskScope): Promise<StoredTask[]>;
  updateTask(input: TaskScope & { taskId: string; changes: TaskChanges }): Promise<StoredTask | undefined>;
  deleteTask(input: TaskScope & { taskId: string }): Promise<boolean>;
  createSubmissionVersion(input: CreateSubmissionVersionInput): Promise<StoredTaskSubmission>;
  getSubmission(submissionId: string): Promise<StoredTaskSubmission | undefined>;
  listSubmissionsForMember(memberProfileId: string): Promise<StoredTaskSubmission[]>;
  listSubmissionsForManager(scope: TaskScope): Promise<StoredTaskSubmission[]>;
  updateSubmission(input: UpdateSubmissionInput): Promise<StoredTaskSubmission | undefined>;
};

function cloneTask(task: StoredTask): StoredTask {
  return { ...task, participantIds: [...task.participantIds], ...(task.targetGroups ? { targetGroups: [...task.targetGroups] } : {}), ...(task.groupParticipantIds ? { groupParticipantIds: Object.fromEntries(Object.entries(task.groupParticipantIds).map(([name, ids]) => [name, [...ids]])) } : {}), ...(task.attachmentFileIds ? { attachmentFileIds: [...task.attachmentFileIds] } : {}), ...(task.attachmentFileNames ? { attachmentFileNames: [...task.attachmentFileNames] } : {}) };
}

function cloneSubmission(submission: StoredTaskSubmission): StoredTaskSubmission {
  return { ...submission, fileIds: [...submission.fileIds] };
}

export function createInMemoryTaskRepository(): TaskRepository {
  const tasks = new Map<string, StoredTask>();
  const submissions = new Map<string, StoredTaskSubmission>();
  const submissionVersions = new Map<string, number>();

  return {
    async saveTask(task) {
      tasks.set(task.id, cloneTask(task));
      return cloneTask(task);
    },

    async getTask(taskId) {
      const task = tasks.get(taskId);
      return task ? cloneTask(task) : undefined;
    },

    async listTasksForMember(memberProfileId) {
      return [...tasks.values()]
        .filter((task) => task.participantIds.includes(memberProfileId))
        .map(cloneTask);
    },

    async listTasksForManager(scope) {
      return [...tasks.values()]
        .filter((task) => task.organizationId === scope.organizationId && task.managerId === scope.managerId)
        .map(cloneTask);
    },

    async updateTask(input) {
      const task = tasks.get(input.taskId);
      if (!task || task.organizationId !== input.organizationId || task.managerId !== input.managerId) return undefined;
      const updated = {
        ...task,
        ...input.changes,
        id: task.id,
        organizationId: task.organizationId,
        managerId: task.managerId,
        participantIds: [...(input.changes.participantIds ?? task.participantIds)],
        targetGroups: [...(input.changes.targetGroups ?? task.targetGroups ?? [])],
        groupParticipantIds: input.changes.groupParticipantIds ?? task.groupParticipantIds,
        attachmentFileIds: [...(input.changes.attachmentFileIds ?? task.attachmentFileIds ?? [])],
        attachmentFileNames: [...(input.changes.attachmentFileNames ?? task.attachmentFileNames ?? [])],
      };
      tasks.set(task.id, cloneTask(updated));
      return cloneTask(updated);
    },

    async deleteTask(input) {
      const task = tasks.get(input.taskId);
      if (!task || task.organizationId !== input.organizationId || task.managerId !== input.managerId) return false;
      return tasks.delete(input.taskId);
    },

    async createSubmissionVersion(input) {
      const task = tasks.get(input.taskId);
      if (!task) throw new Error('Task not found.');
      const versionKey = `${input.taskId}:${input.memberProfileId}`;
      const version = (submissionVersions.get(versionKey) ?? 0) + 1;
      submissionVersions.set(versionKey, version);
      const submission: StoredTaskSubmission = {
        id: `submission-${input.taskId}-${input.memberProfileId}-${version}`,
        taskId: input.taskId,
        organizationId: task.organizationId,
        managerId: task.managerId,
        memberProfileId: input.memberProfileId,
        content: input.content,
        ...(input.link ? { link: input.link } : {}),
        fileIds: [...input.fileIds],
        version,
        late: input.late,
        submittedAt: input.submittedAt,
        status: input.status,
      };
      submissions.set(submission.id, submission);
      return cloneSubmission(submission);
    },

    async getSubmission(submissionId) {
      const submission = submissions.get(submissionId);
      return submission ? cloneSubmission(submission) : undefined;
    },

    async listSubmissionsForMember(memberProfileId) {
      return [...submissions.values()]
        .filter((submission) => submission.memberProfileId === memberProfileId)
        .map(cloneSubmission);
    },

    async listSubmissionsForManager(scope) {
      return [...submissions.values()]
        .filter((submission) => submission.organizationId === scope.organizationId && submission.managerId === scope.managerId)
        .map(cloneSubmission);
    },

    async updateSubmission(input) {
      const submission = submissions.get(input.submissionId);
      if (!submission || submission.organizationId !== input.organizationId || submission.managerId !== input.managerId) return undefined;
      submission.status = input.status;
      submission.memberVisibleFeedback = input.memberVisibleFeedback;
      submission.reviewerUserId = input.reviewerUserId;
      submission.reviewedAt = input.reviewedAt;
      if (input.score === undefined) delete submission.score;
      else submission.score = input.score;
      if (input.rawScore === undefined) delete submission.rawScore;
      else submission.rawScore = input.rawScore;
      if (input.scoreCoefficient === undefined) delete submission.scoreCoefficient;
      else submission.scoreCoefficient = input.scoreCoefficient;
      return cloneSubmission(submission);
    },
  };
}
