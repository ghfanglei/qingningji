type Task = { id: string; organizationId: string; managerId?: string; name?: string; description?: string; fileTypes?: string; maxFileSizeMb?: number; dueAt: string; allowLate: boolean; participantIds: string[] };

export { createTaskCloudFunction } from './cloud-function-entry.ts';
type Submission = {
  id: string;
  taskId: string;
  memberProfileId: string;
  content: string;
  version: number;
  late: boolean;
  submittedAt: string;
  status: string;
  link?: string;
  fileIds: string[];
  score?: number;
  memberVisibleFeedback?: string;
};

export function createTaskService(options: { now: () => string }) {
  const tasks = new Map<string, Task>();
  const submissionCounts = new Map<string, number>();
  const submissions = new Map<string, Submission>();
  function managedSubmission(input: { submissionId: string; organizationId: string; managerId: string }) {
    const submission = submissions.get(input.submissionId);
    if (!submission) throw new Error('Submission not found.');
    const task = tasks.get(submission.taskId);
    if (!task || task.organizationId !== input.organizationId || task.managerId !== input.managerId) throw new Error('Submission is not in a managed task.');
    return submission;
  }
  return {
    publish(task: Task) { tasks.set(task.id, { ...task, participantIds: [...task.participantIds] }); return task; },
    submit(input: { taskId: string; memberProfileId: string; content: string; link?: string; fileIds?: string[] }) {
      const task = tasks.get(input.taskId);
      if (!task) throw new Error('Task not found.');
      if (!task.participantIds.includes(input.memberProfileId)) throw new Error('Member is not in the task participant snapshot.');
      const late = options.now() > task.dueAt;
      if (late && !task.allowLate) throw new Error('Late submissions are not allowed.');
      const key = `${task.id}:${input.memberProfileId}`;
      const version = (submissionCounts.get(key) ?? 0) + 1;
      submissionCounts.set(key, version);
      const submission = { id: `submission-${task.id}-${input.memberProfileId}-${version}`, ...input, fileIds: [...(input.fileIds ?? [])], version, late, submittedAt: options.now(), status: late ? 'late' : 'submitted' };
      submissions.set(submission.id, submission);
      return submission;
    },
    returnForRework(input: { submissionId: string; memberVisibleFeedback: string; reviewerUserId: string }) {
      const submission = submissions.get(input.submissionId);
      if (!submission) throw new Error('Submission not found.');
      submission.status = 'returned';
      submission.memberVisibleFeedback = input.memberVisibleFeedback;
      return { ...submission, reviewerUserId: input.reviewerUserId };
    },
    review(input: { submissionId: string; score: number; memberVisibleFeedback: string; reviewerUserId: string }) {
      const submission = submissions.get(input.submissionId);
      if (!submission) throw new Error('Submission not found.');
      if (!Number.isFinite(input.score) || input.score < 0 || input.score > 100) throw new Error('Review score must be between 0 and 100.');
      submission.status = 'reviewed';
      submission.score = input.score;
      submission.memberVisibleFeedback = input.memberVisibleFeedback;
      return { ...submission, reviewerUserId: input.reviewerUserId };
    },
    listForManager(input: { organizationId: string; managerId: string }) {
      return [...submissions.values()]
        .filter(submission => {
          const task = tasks.get(submission.taskId);
          return task?.organizationId === input.organizationId && task.managerId === input.managerId;
        })
        .map(submission => ({ ...submission, fileIds: [...submission.fileIds] }));
    },
    reviewForManager(input: { submissionId: string; organizationId: string; managerId: string; score: number; memberVisibleFeedback: string; reviewerUserId: string }) {
      const submission = managedSubmission(input);
      if (!Number.isFinite(input.score) || input.score < 0 || input.score > 100) throw new Error('Review score must be between 0 and 100.');
      submission.status = 'reviewed';
      submission.score = input.score;
      submission.memberVisibleFeedback = input.memberVisibleFeedback;
      return { ...submission, reviewerUserId: input.reviewerUserId };
    },
    returnForReworkForManager(input: { submissionId: string; organizationId: string; managerId: string; memberVisibleFeedback: string; reviewerUserId: string }) {
      const submission = managedSubmission(input);
      submission.status = 'returned';
      submission.memberVisibleFeedback = input.memberVisibleFeedback;
      return { ...submission, reviewerUserId: input.reviewerUserId };
    },
    listForMember(input: { memberProfileId: string }) {
      const latestByTask = new Map<string, Submission>();
      submissions.forEach(submission => {
        if (submission.memberProfileId !== input.memberProfileId) return;
        const current = latestByTask.get(submission.taskId);
        if (!current || submission.version > current.version) latestByTask.set(submission.taskId, submission);
      });
      return [...latestByTask.values()].map(submission => {
        const task = tasks.get(submission.taskId);
        return {
        taskId: submission.taskId,
        ...(task?.name ? { name: task.name } : {}),
        ...(task?.description ? { description: task.description } : {}),
        ...(task ? { dueAt: task.dueAt } : {}),
        ...(task?.fileTypes ? { fileTypes: task.fileTypes } : {}),
        ...(task?.maxFileSizeMb ? { maxFileSizeMb: task.maxFileSizeMb } : {}),
        submissionId: submission.id,
        content: submission.content,
        ...(submission.link ? { link: submission.link } : {}),
        fileIds: [...submission.fileIds],
        version: submission.version,
        status: submission.status,
        score: submission.score,
        memberVisibleFeedback: submission.memberVisibleFeedback,
        late: submission.late,
      };
      });
    },
  };
}
