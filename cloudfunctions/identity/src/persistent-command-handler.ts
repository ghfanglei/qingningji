import { authorize, type AuthorizationGrant } from '../../_shared/src/authorize.ts';
import { createPersistentMemberService } from './persistent-member-service.ts';

type PersistentMemberService = ReturnType<typeof createPersistentMemberService>;
type CommandContext = { userId: string; grants: AuthorizationGrant[] };
type CommandRequest = { context: CommandContext; command: string; input: Record<string, unknown> };
type Clock = () => Date;

function organizationIdFrom(input: Record<string, unknown>) {
  if (typeof input.organizationId !== 'string' || !input.organizationId) throw new Error('Organization is required.');
  return input.organizationId;
}

export function createPersistentIdentityCommandHandler(options: { service: PersistentMemberService; now: Clock }) {
  function authorizeMemberManager(context: CommandContext, organizationId: string) {
    authorize({
      userId: context.userId,
      organizationId,
      on: options.now().toISOString().slice(0, 10),
      requiredPermission: 'member.manage',
      grants: context.grants,
    });
  }

  return {
    async handle(request: CommandRequest) {
      const organizationId = organizationIdFrom(request.input);
      authorizeMemberManager(request.context, organizationId);
      const scope = { organizationId, managerId: request.context.userId };

      switch (request.command) {
        case 'identity.members':
          return options.service.listMembers(scope);
        case 'identity.groups':
          return options.service.listGroups(scope);
        case 'identity.member-change-requests':
          return options.service.listMemberChangeRequests(scope);
        case 'identity.member-change-logs':
          return options.service.listMemberChangeLogs(scope);
        case 'identity.import-roster': {
          if (!Array.isArray(request.input.rows)) throw new Error('Roster rows are required.');
          const rows = request.input.rows.map((row) => {
            if (!row || typeof row !== 'object') throw new Error('Roster rows must contain member data.');
            const record = row as Record<string, unknown>;
            if (typeof record.name !== 'string' || typeof record.memberNo !== 'string') throw new Error('Roster rows must contain a member name and number.');
            if (record.groups !== undefined && (!Array.isArray(record.groups) || !record.groups.every((group) => typeof group === 'string'))) {
              throw new Error('Roster groups must be text values.');
            }
            return { name: record.name, memberNo: record.memberNo, groups: record.groups as string[] | undefined };
          });
          return options.service.importRoster({ scope, rows });
        }
        case 'identity.review-member-change-request': {
          if (typeof request.input.requestId !== 'string') throw new Error('Change request is required.');
          if (request.input.decision !== 'approved' && request.input.decision !== 'rejected') throw new Error('A valid review decision is required.');
          return options.service.reviewMemberChangeRequest({
            scope,
            requestId: request.input.requestId,
            reviewerId: request.context.userId,
            decision: request.input.decision,
          });
        }
        default:
          throw new Error('Identity command is not supported.');
      }
    },
  };
}
