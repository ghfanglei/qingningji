import { authorize, type AuthorizationGrant } from '../../_shared/src/authorize.ts';
import { createPersistentTaskService } from './persistent-task-service.ts';
import type { StoredTask, TaskChanges } from './repository.ts';

type PersistentTaskService = ReturnType<typeof createPersistentTaskService>;
type Clock = () => Date;
type ManagerContext = { userId: string; organizationId: string; grants: AuthorizationGrant[] };
type ManagerRequest = { context: ManagerContext; command: string; input: Record<string, unknown> };

function requiredString(input: Record<string, unknown>, name: string) {
  const value = input[name];
  if (typeof value !== 'string' || !value) throw new Error(`${name} is required.`);
  return value;
}

function scoreFrom(input: Record<string, unknown>) {
  if (typeof input.score !== 'number') throw new Error('score is required.');
  return input.score;
}

function requiredBoolean(input: Record<string, unknown>, name: string) {
  const value = input[name];
  if (typeof value !== 'boolean') throw new Error(`${name} is required.`);
  return value;
}

function requiredStringArray(input: Record<string, unknown>, name: string) {
  const value = input[name];
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) throw new Error(`${name} is required.`);
  return [...value] as string[];
}

function groupParticipantIdsFrom(input: Record<string, unknown>) {
  const value = input.groupParticipantIds;
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.values(value).some((ids) => !Array.isArray(ids) || ids.some((id) => typeof id !== 'string'))) throw new Error('Group participants are invalid.');
  return value as Record<string, string[]>;
}

function taskFrom(input: Record<string, unknown>, scope: { organizationId: string; managerId: string }): StoredTask {
  return {
    id: requiredString(input, 'id'),
    ...scope,
    name: requiredString(input, 'name'),
    ...(typeof input.description === 'string' ? { description: input.description } : {}),
    ...(typeof input.guidance === 'string' ? { guidance: input.guidance } : {}),
    ...(typeof input.fileTypes === 'string' ? { fileTypes: input.fileTypes } : {}),
    ...(typeof input.maxFileSizeMb === 'number' ? { maxFileSizeMb: input.maxFileSizeMb } : {}),
    dueAt: requiredString(input, 'dueAt'),
    ...(typeof input.lateDueAt === 'string' && input.lateDueAt ? { lateDueAt: input.lateDueAt } : {}),
    allowLate: requiredBoolean(input, 'allowLate'),
    ...(typeof input.onTimeCoefficient === 'number' ? { onTimeCoefficient: input.onTimeCoefficient } : {}),
    ...(typeof input.lateCoefficient === 'number' ? { lateCoefficient: input.lateCoefficient } : {}),
    ...(Array.isArray(input.targetGroups) ? { targetGroups: requiredStringArray(input, 'targetGroups') } : {}),
    ...('groupParticipantIds' in input ? { groupParticipantIds: groupParticipantIdsFrom(input) } : {}),
    ...(Array.isArray(input.attachmentFileIds) ? { attachmentFileIds: requiredStringArray(input, 'attachmentFileIds') } : {}),
    ...(Array.isArray(input.attachmentFileNames) ? { attachmentFileNames: requiredStringArray(input, 'attachmentFileNames') } : {}),
    participantIds: requiredStringArray(input, 'participantIds'),
  };
}

function changesFrom(input: Record<string, unknown>): TaskChanges {
  const changes: TaskChanges = {};
  if ('name' in input) changes.name = requiredString(input, 'name');
  if ('description' in input && typeof input.description === 'string') changes.description = input.description;
  if ('guidance' in input && typeof input.guidance === 'string') changes.guidance = input.guidance;
  if ('fileTypes' in input && typeof input.fileTypes === 'string') changes.fileTypes = input.fileTypes;
  if ('maxFileSizeMb' in input && typeof input.maxFileSizeMb === 'number') changes.maxFileSizeMb = input.maxFileSizeMb;
  if ('dueAt' in input) changes.dueAt = requiredString(input, 'dueAt');
  if ('lateDueAt' in input) changes.lateDueAt = requiredString(input, 'lateDueAt');
  if ('allowLate' in input) changes.allowLate = requiredBoolean(input, 'allowLate');
  if ('onTimeCoefficient' in input && typeof input.onTimeCoefficient === 'number') changes.onTimeCoefficient = input.onTimeCoefficient;
  if ('lateCoefficient' in input && typeof input.lateCoefficient === 'number') changes.lateCoefficient = input.lateCoefficient;
  if ('targetGroups' in input) changes.targetGroups = requiredStringArray(input, 'targetGroups');
  if ('groupParticipantIds' in input) changes.groupParticipantIds = groupParticipantIdsFrom(input);
  if ('attachmentFileIds' in input) changes.attachmentFileIds = requiredStringArray(input, 'attachmentFileIds');
  if ('attachmentFileNames' in input) changes.attachmentFileNames = requiredStringArray(input, 'attachmentFileNames');
  if ('participantIds' in input) changes.participantIds = requiredStringArray(input, 'participantIds');
  return changes;
}

export function createPersistentTaskManagerCommandHandler(options: { service: PersistentTaskService; now: Clock; validateParticipants?: (scope: { organizationId: string; managerId: string }, participantIds: string[]) => Promise<void> }) {
  function authorizeManager(context: ManagerContext) {
    authorize({
      userId: context.userId,
      organizationId: context.organizationId,
      on: options.now().toISOString().slice(0, 10),
      requiredPermission: 'task.manage',
      grants: context.grants,
    });
  }

  return {
    async handle(request: ManagerRequest) {
      authorizeManager(request.context);
      const scope = { organizationId: request.context.organizationId, managerId: request.context.userId };
      switch (request.command) {
        case 'task.list':
          return options.service.listTasksForManager(scope);
        case 'task.create': {
          const task = taskFrom(request.input, scope);
          await options.validateParticipants?.(scope, task.participantIds);
          return options.service.createForManager(task);
        }
        case 'task.update': {
          const changes = changesFrom(request.input);
          if (changes.participantIds) await options.validateParticipants?.(scope, changes.participantIds);
          return options.service.updateForManager({ ...scope, taskId: requiredString(request.input, 'taskId'), changes });
        }
        case 'task.delete':
          return options.service.deleteForManager({ ...scope, taskId: requiredString(request.input, 'taskId') });
        case 'task.submissions':
          return options.service.listForManager(scope);
        case 'task.review':
          return options.service.reviewForManager({
            ...scope,
            submissionId: requiredString(request.input, 'submissionId'),
            score: scoreFrom(request.input),
            memberVisibleFeedback: requiredString(request.input, 'memberVisibleFeedback'),
            reviewerUserId: request.context.userId,
          });
        case 'task.return':
          return options.service.returnForReworkForManager({
            ...scope,
            submissionId: requiredString(request.input, 'submissionId'),
            memberVisibleFeedback: requiredString(request.input, 'memberVisibleFeedback'),
            reviewerUserId: request.context.userId,
          });
        default:
          throw new Error('Task manager command is not supported.');
      }
    },
  };
}
