"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createInMemoryIdentityRepository = createInMemoryIdentityRepository;
function cloneMember(member) {
    return { ...member, groups: [...member.groups] };
}
function cloneChangeRequest(request) {
    return { ...request, before: { ...request.before }, changes: { ...request.changes } };
}
function cloneChangeLog(log) {
    return { ...log, before: { ...log.before }, after: { ...log.after } };
}
function createInMemoryIdentityRepository() {
    const members = new Map();
    const changeRequests = new Map();
    const changeLogs = new Map();
    return {
        async insertMembers(items) {
            items.forEach((member) => members.set(member.id, cloneMember(member)));
            return items.map(cloneMember);
        },
        async listMembers(scope) {
            return [...members.values()]
                .filter((member) => member.organizationId === scope.organizationId && member.managerId === scope.managerId)
                .map(cloneMember);
        },
        async claimMember(input) {
            const member = members.get(input.memberId);
            if (!member || member.organizationId !== input.organizationId || member.managerId !== input.managerId || member.userId)
                return undefined;
            member.userId = input.userId;
            return cloneMember(member);
        },
        async saveChangeRequest(request) {
            changeRequests.set(request.id, cloneChangeRequest(request));
            return cloneChangeRequest(request);
        },
        async listChangeRequests(scope) {
            return [...changeRequests.values()]
                .filter((request) => request.organizationId === scope.organizationId && request.managerId === scope.managerId)
                .map(cloneChangeRequest);
        },
        async saveChangeLog(log) {
            changeLogs.set(log.id, cloneChangeLog(log));
            return cloneChangeLog(log);
        },
        async listChangeLogs(scope) {
            return [...changeLogs.values()]
                .filter((log) => log.organizationId === scope.organizationId && log.managerId === scope.managerId)
                .map(cloneChangeLog);
        },
        async reviewMemberChangeRequest(input) {
            const request = changeRequests.get(input.requestId);
            if (!request || request.organizationId !== input.organizationId || request.managerId !== input.managerId)
                return { kind: 'not_found' };
            if (request.status !== 'pending')
                return { kind: 'already_reviewed' };
            const member = members.get(request.memberProfileId);
            if (!member || member.organizationId !== input.organizationId || member.managerId !== input.managerId)
                return { kind: 'not_found' };
            const before = { name: member.name, memberNo: member.memberNo };
            if (input.decision === 'approved' && request.type === 'profile') {
                member.name = request.changes.name ?? member.name;
                member.memberNo = request.changes.memberNo ?? member.memberNo;
            }
            if (input.decision === 'approved' && request.type === 'unbind')
                delete member.userId;
            request.status = input.decision;
            request.reviewerId = input.reviewerId;
            request.reviewedAt = input.operatedAt;
            const log = {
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
