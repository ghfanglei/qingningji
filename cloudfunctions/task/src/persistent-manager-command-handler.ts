import { authorize, type AuthorizationGrant } from '../../_shared/src/authorize.ts';
import { createPersistentTaskService } from './persistent-task-service.ts';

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

export function createPersistentTaskManagerCommandHandler(options: { service: PersistentTaskService; now: Clock }) {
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
