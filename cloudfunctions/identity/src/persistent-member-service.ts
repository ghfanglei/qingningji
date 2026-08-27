import type { IdentityRepository, IdentityScope, StoredMember } from './repository.ts';

export type RosterRow = {
  name: string;
  memberNo: string;
  groups?: string[];
};

type PersistentMemberServiceOptions = {
  repository: IdentityRepository;
  idGenerator: () => string;
};

function normalizeGroups(groups: string[] | undefined): string[] {
  const values = groups ?? [];
  return [...new Set(values.flatMap((group) => group.split(/[；;]/)).map((group) => group.trim()).filter(Boolean))];
}

function memberKey(member: Pick<StoredMember, 'name' | 'memberNo'>): string {
  return `${member.name}\u0000${member.memberNo}`;
}

export function createPersistentMemberService({ repository, idGenerator }: PersistentMemberServiceOptions) {
  return {
    async importRoster({ scope, rows }: { scope: IdentityScope; rows: RosterRow[] }) {
      const existingMembers = await repository.listMembers(scope);
      const memberKeys = new Set(existingMembers.map(memberKey));
      const members: StoredMember[] = rows.map((row) => {
        const name = row.name.trim();
        const memberNo = row.memberNo.trim();
        if (!name || !memberNo) throw new Error('Roster member name and number are required.');

        const member = {
          id: idGenerator(),
          organizationId: scope.organizationId,
          managerId: scope.managerId,
          name,
          memberNo,
          groups: normalizeGroups(row.groups),
        };
        const key = memberKey(member);
        if (memberKeys.has(key)) throw new Error('Duplicate member in roster import.');
        memberKeys.add(key);
        return member;
      });

      return { createdMembers: await repository.insertMembers(members) };
    },

    async listMembers(scope: IdentityScope) {
      return repository.listMembers(scope);
    },

    async listGroups(scope: IdentityScope) {
      const counts = new Map<string, number>();
      for (const member of await repository.listMembers(scope)) {
        member.groups.forEach((group) => counts.set(group, (counts.get(group) ?? 0) + 1));
      }
      return [...counts.entries()]
        .map(([name, memberCount]) => ({ name, memberCount }))
        .sort((left, right) => right.memberCount - left.memberCount || left.name.localeCompare(right.name, 'zh-CN'));
    },

    async claimMember({ scope, userId, name, memberNo }: { scope: IdentityScope; userId: string; name: string; memberNo: string }) {
      const member = (await repository.listMembers(scope)).find((item) => item.name === name.trim() && item.memberNo === memberNo.trim());
      if (!member) throw new Error('Member roster record was not found.');

      const claimed = await repository.claimMember({ ...scope, memberId: member.id, userId });
      if (!claimed) throw new Error('Member roster record is already claimed.');
      return { memberProfileId: claimed.id, userId: claimed.userId };
    },
  };
}
