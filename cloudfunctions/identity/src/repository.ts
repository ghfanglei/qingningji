export type IdentityScope = { organizationId: string; managerId: string };

export type StoredMember = {
  id: string;
  organizationId: string;
  managerId: string;
  name: string;
  memberNo: string;
  personType?: 'student' | 'employee' | 'unspecified';
  status?: 'active' | 'archived';
  groups: string[];
  userId?: string;
  createdAt?: string;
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
  reviewedAt?: string;
  reviewerId?: string;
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

type ReviewMemberChangeRequestInput = IdentityScope & {
  requestId: string;
  reviewerId: string;
  decision: 'approved' | 'rejected';
  logId: string;
  operatedAt: string;
};

export type ReviewMemberChangeRequestResult =
  | { kind: 'not_found' }
  | { kind: 'already_reviewed' }
  | { kind: 'reviewed'; request: StoredChangeRequest; log: StoredChangeLog };

export type IdentityRepository = {
  insertMembers(items: StoredMember[]): Promise<StoredMember[]>;
  listMembers(scope: IdentityScope): Promise<StoredMember[]>;
  listArchivedMembers(scope: IdentityScope): Promise<StoredMember[]>;
  claimMember(input: IdentityScope & { memberId: string; userId: string }): Promise<StoredMember | undefined>;
  updateMember(input: IdentityScope & { memberId: string; changes: Partial<Pick<StoredMember, 'name' | 'memberNo' | 'personType' | 'groups'>> }): Promise<StoredMember | undefined>;
  archiveMember(input: IdentityScope & { memberId: string }): Promise<boolean>;
  restoreMember(input: IdentityScope & { memberId: string }): Promise<boolean>;
  unbindMember(input: IdentityScope & { memberId: string; expectedUserId: string }): Promise<boolean>;
  saveChangeRequest(request: StoredChangeRequest): Promise<StoredChangeRequest>;
  listChangeRequests(scope: IdentityScope): Promise<StoredChangeRequest[]>;
  saveChangeLog(log: StoredChangeLog): Promise<StoredChangeLog>;
  listChangeLogs(scope: IdentityScope): Promise<StoredChangeLog[]>;
  reviewMemberChangeRequest(input: ReviewMemberChangeRequestInput): Promise<ReviewMemberChangeRequestResult>;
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
        .filter((member) => member.organizationId === scope.organizationId && member.managerId === scope.managerId && member.status !== 'archived')
        .map(cloneMember);
    },

    async listArchivedMembers(scope: IdentityScope) {
      return [...members.values()]
        .filter((member) => member.organizationId === scope.organizationId && member.managerId === scope.managerId && member.status === 'archived')
        .map(cloneMember);
    },

    async updateMember(input) {
      const member = members.get(input.memberId);
      if (!member || member.organizationId !== input.organizationId || member.managerId !== input.managerId || member.status === 'archived') return undefined;
      Object.assign(member, input.changes);
      return cloneMember(member);
    },

    async archiveMember(input) {
      const member = members.get(input.memberId);
      if (!member || member.organizationId !== input.organizationId || member.managerId !== input.managerId || member.status === 'archived') return false;
      member.status = 'archived';
      return true;
    },

    async restoreMember(input) {
      const member = members.get(input.memberId);
      if (!member || member.organizationId !== input.organizationId || member.managerId !== input.managerId || member.status !== 'archived') return false;
      member.status = 'active';
      return true;
    },

    async unbindMember(input) {
      const member = members.get(input.memberId);
      if (!member || member.organizationId !== input.organizationId || member.managerId !== input.managerId || member.status === 'archived' || member.userId !== input.expectedUserId) return false;
      delete member.userId;
      return true;
    },

    async claimMember(input: IdentityScope & { memberId: string; userId: string }) {
      const member = members.get(input.memberId);
      if (!member || member.organizationId !== input.organizationId || member.managerId !== input.managerId || member.status === 'archived' || (member.userId && member.userId !== input.userId)) return undefined;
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

    async reviewMemberChangeRequest(input: ReviewMemberChangeRequestInput): Promise<ReviewMemberChangeRequestResult> {
      const request = changeRequests.get(input.requestId);
      if (!request || request.organizationId !== input.organizationId || request.managerId !== input.managerId) return { kind: 'not_found' };
      if (request.status !== 'pending') return { kind: 'already_reviewed' };

      const member = members.get(request.memberProfileId);
      if (!member || member.organizationId !== input.organizationId || member.managerId !== input.managerId) return { kind: 'not_found' };

      const before = { name: member.name, memberNo: member.memberNo };
      if (input.decision === 'approved' && request.type === 'profile') {
        member.name = request.changes.name ?? member.name;
        member.memberNo = request.changes.memberNo ?? member.memberNo;
      }
      if (input.decision === 'approved' && request.type === 'unbind') delete member.userId;

      request.status = input.decision;
      request.reviewerId = input.reviewerId;
      request.reviewedAt = input.operatedAt;
      const log: StoredChangeLog = {
        id: input.logId,
        organizationId: input.organizationId,
        managerId: input.managerId,
        memberProfileId: member.id,
        requestId: request.id,
        type: request.type,
        action: input.decision,
        before,
        after: { name: member.name, memberNo: member.memberNo },
        operatorId: input.reviewerId,
        operatedAt: input.operatedAt,
      };
      changeLogs.set(log.id, cloneChangeLog(log));
      return { kind: 'reviewed', request: cloneChangeRequest(request), log: cloneChangeLog(log) };
    },
  };
}
