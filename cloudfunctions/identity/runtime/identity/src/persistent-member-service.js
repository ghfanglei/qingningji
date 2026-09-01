"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPersistentMemberService = createPersistentMemberService;
function normalizeGroups(groups) {
    const values = groups ?? [];
    return [...new Set(values.flatMap((group) => group.split(/[；;]/)).map((group) => group.trim()).filter(Boolean))];
}
function memberKey(member) {
    return `${member.name}\u0000${member.memberNo}`;
}
function createPersistentMemberService({ repository, idGenerator, now = () => new Date() }) {
    return {
        async importRoster({ scope, rows }) {
            const existingMembers = await repository.listMembers(scope);
            const memberKeys = new Set(existingMembers.map(memberKey));
            const members = rows.map((row) => {
                const name = row.name.trim();
                const memberNo = row.memberNo.trim();
                if (!name || !memberNo)
                    throw new Error('Roster member name and number are required.');
                const member = {
                    id: idGenerator(),
                    organizationId: scope.organizationId,
                    managerId: scope.managerId,
                    name,
                    memberNo,
                    groups: normalizeGroups(row.groups),
                };
                const key = memberKey(member);
                if (memberKeys.has(key))
                    throw new Error('Duplicate member in roster import.');
                memberKeys.add(key);
                return member;
            });
            return { createdMembers: await repository.insertMembers(members) };
        },
        async listMembers(scope) {
            return repository.listMembers(scope);
        },
        async listGroups(scope) {
            const counts = new Map();
            for (const member of await repository.listMembers(scope)) {
                member.groups.forEach((group) => counts.set(group, (counts.get(group) ?? 0) + 1));
            }
            return [...counts.entries()]
                .map(([name, memberCount]) => ({ name, memberCount }))
                .sort((left, right) => right.memberCount - left.memberCount || left.name.localeCompare(right.name, 'zh-CN'));
        },
        async claimMember({ scope, userId, name, memberNo }) {
            const member = (await repository.listMembers(scope)).find((item) => item.name === name.trim() && item.memberNo === memberNo.trim());
            if (!member)
                throw new Error('Member roster record was not found.');
            const claimed = await repository.claimMember({ ...scope, memberId: member.id, userId });
            if (!claimed)
                throw new Error('Member roster record is already claimed.');
            return { memberProfileId: claimed.id, userId: claimed.userId };
        },
        async submitMemberChangeRequest(input) {
            const member = (await repository.listMembers(input.scope)).find((item) => item.id === input.memberProfileId);
            if (!member || member.userId !== input.userId)
                throw new Error('Change requests can only be submitted by the claimed member.');
            const reason = input.reason.trim();
            if (!reason)
                throw new Error('A change reason is required.');
            const changes = Object.fromEntries(Object.entries(input.changes)
                .filter(([field]) => input.type === 'profile' && (field === 'name' || field === 'memberNo'))
                .map(([field, value]) => [field, value.trim()])
                .filter(([, value]) => Boolean(value)));
            if (input.type === 'profile' && Object.keys(changes).length === 0)
                throw new Error('Profile changes must include a name or member number.');
            if (input.type === 'unbind' && Object.keys(input.changes).length > 0)
                throw new Error('Unbind requests cannot change profile fields.');
            const request = {
                id: idGenerator(),
                organizationId: input.scope.organizationId,
                managerId: input.scope.managerId,
                memberProfileId: member.id,
                userId: input.userId,
                type: input.type,
                before: { name: member.name, memberNo: member.memberNo },
                changes,
                reason,
                status: 'pending',
                requestedAt: now().toISOString(),
            };
            return repository.saveChangeRequest(request);
        },
        async listMemberChangeRequests(scope) {
            return repository.listChangeRequests(scope);
        },
        async reviewMemberChangeRequest(input) {
            const result = await repository.reviewMemberChangeRequest({
                ...input.scope,
                requestId: input.requestId,
                reviewerId: input.reviewerId,
                decision: input.decision,
                logId: idGenerator(),
                operatedAt: now().toISOString(),
            });
            if (result.kind === 'not_found')
                throw new Error('Change request was not found.');
            if (result.kind === 'already_reviewed')
                throw new Error('Change request has already been reviewed.');
            return result.request;
        },
        async listMemberChangeLogs(scope) {
            return repository.listChangeLogs(scope);
        },
    };
}
