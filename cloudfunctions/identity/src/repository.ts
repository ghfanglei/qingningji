export type IdentityScope = { organizationId: string; managerId: string };

export type StoredMember = {
  id: string;
  organizationId: string;
  managerId: string;
  name: string;
  memberNo: string;
  groups: string[];
  userId?: string;
};

export type StoredChangeRequest = {
  id: string;
  organizationId: string;
  managerId: string;
  memberProfileId: string;
  userId: string;
  type: 'profile' | 'unbind';
  before: { name: string; memberNo: string };
  changes: Record<string, string>;
  reason: string;
  status: 'pending' | 'approved' | 'rejected';
  requestedAt: string;
};

export type StoredChangeLog = {
  id: string;
  organizationId: string;
  managerId: string;
  memberProfileId: string;
  requestId: string;
  type: 'profile' | 'unbind';
  action: 'approved' | 'rejected';
  before: { name: string; memberNo: string };
  after: { name: string; memberNo: string };
  operatorId: string;
  operatedAt: string;
};

export type IdentityRepository = {
  insertMembers(items: StoredMember[]): Promise<StoredMember[]>;
  listMembers(scope: IdentityScope): Promise<StoredMember[]>;
  claimMember(input: IdentityScope & { memberId: string; userId: string }): Promise<StoredMember | undefined>;
  saveChangeRequest(request: StoredChangeRequest): Promise<StoredChangeRequest>;
  listChangeRequests(scope: IdentityScope): Promise<StoredChangeRequest[]>;
  saveChangeLog(log: StoredChangeLog): Promise<StoredChangeLog>;
  listChangeLogs(scope: IdentityScope): Promise<StoredChangeLog[]>;
};

function cloneMember(member: StoredMember): StoredMember {
  return { ...member, groups: [...member.groups] };
}

function cloneChangeRequest(request: StoredChangeRequest): StoredChangeRequest {
  return { ...request, before: { ...request.before }, changes: { ...request.changes } };
}

function cloneChangeLog(log: StoredChangeLog): StoredChangeLog {
  return { ...log, before: { ...log.before }, after: { ...log.after } };
}

export function createInMemoryIdentityRepository(): IdentityRepository {
  const members = new Map<string, StoredMember>();
  const changeRequests = new Map<string, StoredChangeRequest>();
  const changeLogs = new Map<string, StoredChangeLog>();

  return {
    async insertMembers(items: StoredMember[]) {
      items.forEach((member) => members.set(member.id, cloneMember(member)));
      return items.map(cloneMember);
    },

    async listMembers(scope: IdentityScope) {
      return [...members.values()]
        .filter((member) => member.organizationId === scope.organizationId && member.managerId === scope.managerId)
        .map(cloneMember);
    },

    async claimMember(input: IdentityScope & { memberId: string; userId: string }) {
      const member = members.get(input.memberId);
      if (!member || member.organizationId !== input.organizationId || member.managerId !== input.managerId || member.userId) return undefined;
      member.userId = input.userId;
      return cloneMember(member);
    },

    async saveChangeRequest(request: StoredChangeRequest) {
      changeRequests.set(request.id, cloneChangeRequest(request));
      return cloneChangeRequest(request);
    },

    async listChangeRequests(scope: IdentityScope) {
      return [...changeRequests.values()]
        .filter((request) => request.organizationId === scope.organizationId && request.managerId === scope.managerId)
        .map(cloneChangeRequest);
    },

    async saveChangeLog(log: StoredChangeLog) {
      changeLogs.set(log.id, cloneChangeLog(log));
      return cloneChangeLog(log);
    },

    async listChangeLogs(scope: IdentityScope) {
      return [...changeLogs.values()]
        .filter((log) => log.organizationId === scope.organizationId && log.managerId === scope.managerId)
        .map(cloneChangeLog);
    },
  };
}
