import { apiCommand } from './api.ts';
import type { ManagerScope } from './member-workspace.ts';

export type MemberChangeRequest = { id: string; status: 'pending' | 'approved' | 'rejected'; [key: string]: unknown };
export type MemberChangeLog = { id: string; action: 'approved' | 'rejected'; [key: string]: unknown };
type Decision = 'approved' | 'rejected';
type Command = (command: string, input: Record<string, unknown>) => Promise<unknown>;

export function createMemberReviewGateway(command: Command = apiCommand) {
  return {
    async load(scope: ManagerScope) {
      const [requests, logs] = await Promise.all([
        command('identity.member-change-requests', scope),
        command('identity.member-change-logs', scope),
      ]);
      return { requests: requests as MemberChangeRequest[], logs: logs as MemberChangeLog[] };
    },
    async review(scope: ManagerScope, requestId: string, decision: Decision) {
      return command('identity.review-member-change-request', { ...scope, requestId, decision }) as Promise<MemberChangeRequest>;
    },
  };
}
