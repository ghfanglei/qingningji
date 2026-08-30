import { apiCommand } from './api.ts';

type Command = (command: string, input: Record<string, unknown>) => Promise<unknown>;
type TaskInput = Record<string, unknown>;

const CREATE_FIELDS = [
  'id', 'name', 'description', 'fileTypes', 'maxFileSizeMb', 'dueAt', 'allowLate', 'participantIds',
] as const;
const UPDATE_FIELDS = [
  'name', 'description', 'fileTypes', 'maxFileSizeMb', 'dueAt', 'allowLate', 'participantIds',
] as const;

function select(input: TaskInput, fields: readonly string[]) {
  return Object.fromEntries(fields.filter((field) => field in input).map((field) => [field, input[field]]));
}

export function createTaskWorkspaceGateway(command: Command = apiCommand) {
  return {
    list() {
      return command('task.list', {});
    },
    create(input: TaskInput) {
      return command('task.create', select(input, CREATE_FIELDS));
    },
    update(taskId: string, changes: TaskInput) {
      return command('task.update', { taskId, ...select(changes, UPDATE_FIELDS) });
    },
    delete(taskId: string) {
      return command('task.delete', { taskId });
    },
    listSubmissions() {
      return command('task.submissions', {});
    },
    review(submissionId: string, score: number, memberVisibleFeedback: string) {
      return command('task.review', { submissionId, score, memberVisibleFeedback });
    },
    returnForRework(submissionId: string, memberVisibleFeedback: string) {
      return command('task.return', { submissionId, memberVisibleFeedback });
    },
  };
}
