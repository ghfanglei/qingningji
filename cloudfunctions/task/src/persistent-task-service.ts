import type { StoredTask, StoredTaskSubmission, TaskChanges, TaskRepository, TaskScope } from './repository.ts';

type PersistentTaskServiceOptions = {
  repository: TaskRepository;
  now?: () => Date;
};

type SubmitTaskInput = {
  taskId: string;
  memberProfileId: string;
  content: string;
  link?: string;
  fileIds?: string[];
};

type ReviewTaskInput = TaskScope & {
  submissionId: string;
  score: number;
  memberVisibleFeedback: string;
  reviewerUserId: string;
};

type ReturnTaskInput = TaskScope & {
  submissionId: string;
  memberVisibleFeedback: string;
  reviewerUserId: string;
};

function taskSummary(task: StoredTask) {
  return {
    taskId: task.id,
    ...(task.name ? { name: task.name } : {}),
    ...(task.description ? { description: task.description } : {}),
    dueAt: task.dueAt,
    ...(task.fileTypes ? { fileTypes: task.fileTypes } : {}),
    ...(task.maxFileSizeMb !== undefined ? { maxFileSizeMb: task.maxFileSizeMb } : {}),
  };
}

function submissionSummary(submission: StoredTaskSubmission) {
  return {
    submissionId: submission.id,
    content: submission.content,
    ...(submission.link ? { link: submission.link } : {}),
    fileIds: [...submission.fileIds],
    version: submission.version,
    status: submission.status,
    ...(submission.score !== undefined ? { score: submission.score } : {}),
    ...(submission.memberVisibleFeedback ? { memberVisibleFeedback: submission.memberVisibleFeedback } : {}),
    late: submission.late,
  };
}

function feedbackFrom(value: string) {
  const feedback = value.trim();
  if (!feedback) throw new Error('Member-visible feedback is required.');
  return feedback;
}

export function createPersistentTaskService({ repository, now = () => new Date() }: PersistentTaskServiceOptions) {
  return {
    async publish(task: StoredTask) {
      return repository.saveTask(task);
    },

    async createForManager(task: StoredTask) {
      return repository.saveTask(task);
    },

    async listTasksForManager(scope: TaskScope) {
      return repository.listTasksForManager(scope);
    },

    async updateForManager(input: TaskScope & { taskId: string; changes: TaskChanges }) {
      const task = await repository.updateTask(input);
      if (!task) throw new Error('Task is not in a managed task workspace.');
      return task;
    },

    async deleteForManager(input: TaskScope & { taskId: string }) {
      const deleted = await repository.deleteTask(input);
      if (!deleted) throw new Error('Task is not in a managed task workspace.');
      return true;
    },

    async submit(input: SubmitTaskInput) {
      const task = await repository.getTask(input.taskId);
      if (!task) throw new Error('Task not found.');
      if (!task.participantIds.includes(input.memberProfileId)) throw new Error('Member is not in the task participant snapshot.');

      const submittedAt = now();
      const late = submittedAt.getTime() > new Date(task.dueAt).getTime();
      if (late && !task.allowLate) throw new Error('Late submissions are not allowed.');

      return repository.createSubmissionVersion({
        taskId: task.id,
        memberProfileId: input.memberProfileId,
        content: input.content,
        ...(input.link ? { link: input.link } : {}),
        fileIds: [...(input.fileIds ?? [])],
        late,
        submittedAt: submittedAt.toISOString(),
        status: late ? 'late' : 'submitted',
      });
    },

    async listForMember({ memberProfileId }: { memberProfileId: string }) {
      const [tasks, submissions] = await Promise.all([
        repository.listTasksForMember(memberProfileId),
        repository.listSubmissionsForMember(memberProfileId),
      ]);
      const latestByTask = new Map<string, StoredTaskSubmission>();
      submissions.forEach((submission) => {
        const current = latestByTask.get(submission.taskId);
        if (!current || submission.version > current.version) latestByTask.set(submission.taskId, submission);
      });

      return tasks.map((task) => {
        const submission = latestByTask.get(task.id);
        return submission
          ? { ...taskSummary(task), ...submissionSummary(submission) }
          : { ...taskSummary(task), status: 'not_submitted' as const };
      });
    },

    async listForManager(scope: TaskScope) {
      return repository.listSubmissionsForManager(scope);
    },

    async reviewForManager(input: ReviewTaskInput) {
      if (!Number.isFinite(input.score) || input.score < 0 || input.score > 100) throw new Error('Review score must be between 0 and 100.');
      const submission = await repository.updateSubmission({
        organizationId: input.organizationId,
        managerId: input.managerId,
        submissionId: input.submissionId,
        status: 'reviewed',
        score: input.score,
        memberVisibleFeedback: feedbackFrom(input.memberVisibleFeedback),
        reviewerUserId: input.reviewerUserId,
        reviewedAt: now().toISOString(),
      });
      if (!submission) throw new Error('Submission is not in a managed task.');
      return submission;
    },

    async returnForReworkForManager(input: ReturnTaskInput) {
      const submission = await repository.updateSubmission({
        organizationId: input.organizationId,
        managerId: input.managerId,
        submissionId: input.submissionId,
        status: 'returned',
        memberVisibleFeedback: feedbackFrom(input.memberVisibleFeedback),
        reviewerUserId: input.reviewerUserId,
        reviewedAt: now().toISOString(),
      });
      if (!submission) throw new Error('Submission is not in a managed task.');
      return submission;
    },
  };
}
