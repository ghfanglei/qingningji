type Task = { id: string; organizationId: string; dueAt: string; allowLate: boolean; participantIds: string[] };

export function createTaskService(options: { now: () => string }) {
  const tasks = new Map<string, Task>();
  const submissionCounts = new Map<string, number>();
  return {
    publish(task: Task) { tasks.set(task.id, { ...task, participantIds: [...task.participantIds] }); return task; },
    submit(input: { taskId: string; memberProfileId: string; content: string }) {
      const task = tasks.get(input.taskId);
      if (!task) throw new Error('Task not found.');
      if (!task.participantIds.includes(input.memberProfileId)) throw new Error('Member is not in the task participant snapshot.');
      const late = options.now() > task.dueAt;
      if (late && !task.allowLate) throw new Error('Late submissions are not allowed.');
      const key = `${task.id}:${input.memberProfileId}`;
      const version = (submissionCounts.get(key) ?? 0) + 1;
      submissionCounts.set(key, version);
      return { ...input, version, late, submittedAt: options.now(), status: late ? 'late' : 'submitted' };
    },
  };
}
