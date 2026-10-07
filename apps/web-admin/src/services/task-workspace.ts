import { apiCommand } from './api.ts';

type Command = (command: string, input: Record<string, unknown>) => Promise<unknown>;
type TaskInput = Record<string, unknown>;

const CREATE_FIELDS = [
  'id', 'name', 'description', 'guidance', 'fileTypes', 'maxFileSizeMb', 'dueAt', 'lateDueAt', 'allowLate', 'onTimeCoefficient', 'lateCoefficient', 'targetGroups', 'groupParticipantIds', 'attachmentFileIds', 'attachmentFileNames', 'participantIds',
] as const;
const UPDATE_FIELDS = [
  'name', 'description', 'guidance', 'fileTypes', 'maxFileSizeMb', 'dueAt', 'lateDueAt', 'allowLate', 'onTimeCoefficient', 'lateCoefficient', 'targetGroups', 'groupParticipantIds', 'attachmentFileIds', 'attachmentFileNames', 'participantIds',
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
    upload(name: string, base64: string) {
      return command('task.upload', { name, base64 }) as Promise<{ fileId: string; name: string }>;
    },
    fileUrl(fileId: string) {
      return command('task.file-url', { fileId }) as Promise<{ url: string }>;
    },
    previewFile(fileId: string) {
      return command('task.file-preview', { fileId }) as Promise<{ kind: 'text' | 'pdf' | 'image' | 'unsupported'; text?: string; url?: string }>;
    },
    suggestReview(submissionId: string) {
      return command('task.ai-review', { submissionId }) as Promise<{ score: number; feedback: string; reasoning: string }>;
    },
    review(submissionId: string, score: number, memberVisibleFeedback: string) {
      return command('task.review', { submissionId, score, memberVisibleFeedback });
    },
    returnForRework(submissionId: string, memberVisibleFeedback: string) {
      return command('task.return', { submissionId, memberVisibleFeedback });
    },
  };
}
