import { authorize, type AuthorizationGrant } from '../../_shared/src/authorize.ts';
import { createTaskService } from './index.ts';

type TaskService = ReturnType<typeof createTaskService>;
type Clock = () => Date;
type ManagerContext = { userId: string; organizationId: string; grants: AuthorizationGrant[] };
type ManagerRequest = { context: ManagerContext; command: string; input: Record<string, unknown> };

function requiredString(input: Record<string, unknown>, name: string) {
  if (typeof input[name] !== 'string' || !input[name]) throw new Error(`${name} is required.`);
  return input[name];
}

function scoreFrom(input: Record<string, unknown>) {
  if (typeof input.score !== 'number') throw new Error('score is required.');
  return input.score;
}

export function createTaskManagerCommandHandler(options: { service: TaskService; now: Clock }) {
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
    handle(request: ManagerRequest) {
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
