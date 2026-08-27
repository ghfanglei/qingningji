import { apiCommand } from './api.ts';

export type ManagedMember = { id: string; name: string; memberNo: string; groups: string[] };
export type ManagedGroup = { name: string; memberCount: number };
export type ManagerScope = { organizationId: string; managerId: string };
export type RosterImportRow = { name: string; memberNo: string; groups?: string[] };
type Command = (command: string, input: Record<string, unknown>) => Promise<unknown>;

export function createMemberWorkspaceGateway(command: Command = apiCommand) {
  return {
    async load(scope: ManagerScope) {
      const [members, groups] = await Promise.all([
        command('identity.members', scope),
        command('identity.groups', scope),
      ]);
      return { members: members as ManagedMember[], groups: groups as ManagedGroup[] };
    },
    async importRoster(scope: ManagerScope, rows: RosterImportRow[]) {
      return command('identity.import-roster', { ...scope, rows }) as Promise<{ createdMembers: ManagedMember[] }>;
    },
  };
}
