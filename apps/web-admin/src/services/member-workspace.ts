import { apiCommand } from './api.ts';

export type ManagedMember = { id: string; name: string; memberNo: string; personType?: 'student' | 'employee' | 'unspecified'; groups: string[]; userId?: string; createdAt?: string };
export type ManagedGroup = { name: string; memberCount: number };
export type ManagerScope = { organizationId: string; managerId: string };
export type RosterImportRow = { name: string; memberNo: string; personType?: 'student' | 'employee' | 'unspecified'; groups?: string[] };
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
      return command('identity.import-roster', { ...scope, rows }) as Promise<{ createdMembers: ManagedMember[]; updatedMembers?: ManagedMember[]; skippedCount?: number }>;
    },
    async updateMember(scope: ManagerScope, memberId: string, changes: Partial<RosterImportRow>) {
      return command('identity.update-member', { ...scope, memberId, changes }) as Promise<ManagedMember>;
    },
    async archiveMember(scope: ManagerScope, memberId: string) {
      return command('identity.archive-member', { ...scope, memberId }) as Promise<{ memberId: string; status: 'archived' }>;
    },
    async listArchivedMembers(scope: ManagerScope) {
      return command('identity.archived-members', scope) as Promise<ManagedMember[]>;
    },
    async restoreMember(scope: ManagerScope, memberId: string) {
      return command('identity.restore-member', { ...scope, memberId }) as Promise<{ memberId: string; status: 'active' }>;
    },
    async unbindMember(scope: ManagerScope, memberId: string) {
      return command('identity.unbind-member', { ...scope, memberId }) as Promise<{ memberId: string; status: 'unbound' }>;
    },
    async deleteGroup(scope: ManagerScope, groupName: string) {
      return command('identity.delete-group', { ...scope, groupName }) as Promise<{ groupName: string; affectedMembers: number }>;
    },
  };
}
