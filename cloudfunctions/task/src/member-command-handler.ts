import { authorize, type AuthorizationGrant } from '../../_shared/src/authorize.ts';
import { createTaskService } from './index.ts';

type TaskService = ReturnType<typeof createTaskService>;
type Clock = () => Date;
type MemberContext = {
  userId: string;
  organizationId: string;
  memberProfileId: string;
  grants: AuthorizationGrant[];
};
type MemberRequest = { context: MemberContext; command: string; input: Record<string, unknown> };

function stringField(input: Record<string, unknown>, name: string, required = true) {
  const value = input[name];
  if (typeof value === 'string') return value;
  if (!required) return '';
  throw new Error(`${name} is required.`);
}

function fileIdsFrom(input: Record<string, unknown>) {
  if (input.fileIds === undefined) return [];
  if (!Array.isArray(input.fileIds) || input.fileIds.some(item => typeof item !== 'string')) throw new Error('fileIds must be a list of file identifiers.');
  return [...input.fileIds];
}

export function createTaskMemberCommandHandler(options: { service: TaskService; now: Clock }) {
  function authorizeMember(context: MemberContext) {
    authorize({
      userId: context.userId,
      organizationId: context.organizationId,
      on: options.now().toISOString().slice(0, 10),
      grants: context.grants,
    });
  }

  return {
    handle(request: MemberRequest) {
      authorizeMember(request.context);
      switch (request.command) {
        case 'task.submit':
          return options.service.submit({
            taskId: stringField(request.input, 'taskId'),
            content: stringField(request.input, 'content', false),
            link: stringField(request.input, 'link', false) || undefined,
            fileIds: fileIdsFrom(request.input),
            memberProfileId: request.context.memberProfileId,
          });
        case 'task.mine':
          return options.service.listForMember({ memberProfileId: request.context.memberProfileId });
        default:
          throw new Error('Task member command is not supported.');
      }
    },
  };
}
