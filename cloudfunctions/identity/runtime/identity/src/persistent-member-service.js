"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createPersistentMemberService = createPersistentMemberService;
function normalizeGroups(groups) {
    const values = groups ?? [];
    return [...new Set(values.flatMap((group) => group.split(/[；;]/)).map((group) => group.trim()).filter(Boolean))];
}
function createPersistentMemberService({ repository, idGenerator, now = () => new Date() }) {
    return {
        async importRoster({ scope, rows }) {
            const existingMembers = await repository.listMembers(scope);
            const existingByNumber = new Map();
            for (const existing of existingMembers) {
                if (existingByNumber.has(existing.memberNo))
                    throw new Error(`名册中已有重复编号 ${existing.memberNo}，请先处理。`);
                existingByNumber.set(existing.memberNo, existing);
            }
            const fileNumbers = new Set();
            const updates = [];
            const members = [];
            let skippedCount = 0;
            for (const row of rows) {
                const name = row.name.trim();
                const memberNo = row.memberNo.trim();
                if (!name || !memberNo)
                    throw new Error('Roster member name and number are required.');
                if (row.personType !== undefined && !['student', 'employee', 'unspecified'].includes(row.personType))
                    throw new Error('Invalid person type.');
                if (fileNumbers.has(memberNo))
                    throw new Error(`导入文件中编号 ${memberNo} 重复，请先处理。`);
                fileNumbers.add(memberNo);
                const groups = normalizeGroups(row.groups);
                const existing = existingByNumber.get(memberNo);
                if (existing) {
                    if (existing.name !== name)
                        throw new Error(`编号 ${memberNo} 已属于其他姓名，请先核对。`);
                    const currentType = existing.personType ?? 'unspecified';
                    if (row.personType && row.personType !== 'unspecified' && currentType !== 'unspecified' && currentType !== row.personType)
                        throw new Error(`编号 ${memberNo} 的人员身份与现有名册不一致。`);
                    const mergedGroups = [...new Set([...existing.groups, ...groups])];
                    const personType = currentType === 'unspecified' ? row.personType ?? currentType : currentType;
                    if (mergedGroups.length !== existing.groups.length || personType !== existing.personType)
                        updates.push({ member: existing, groups: mergedGroups, personType });
                    else
                        skippedCount += 1;
                    continue;
                }
                const member = {
                    id: idGenerator(),
                    organizationId: scope.organizationId,
                    managerId: scope.managerId,
                    name,
                    memberNo,
                    personType: row.personType ?? 'unspecified',
                    groups,
                };
                members.push(member);
            }
            const updatedMembers = [];
            for (const update of updates) {
                const saved = await repository.updateMember({ ...scope, memberId: update.member.id, changes: { groups: update.groups, personType: update.personType } });
                if (!saved)
                    throw new Error('人员导入未完成，请重试同一文件。');
                updatedMembers.push(saved);
            }
            const createdMembers = await repository.insertMembers(members);
            return { createdMembers, updatedMembers, skippedCount };
        },
        async listMembers(scope) {
            return repository.listMembers(scope);
        },
        async listArchivedMembers(scope) {
            return repository.listArchivedMembers(scope);
        },
        async updateMember({ scope, memberId, changes }) {
            const current = (await repository.listMembers(scope)).find((item) => item.id === memberId);
            if (!current)
                throw new Error('Member roster record was not found.');
            const name = changes.name === undefined ? current.name : changes.name.trim();
            const memberNo = changes.memberNo === undefined ? current.memberNo : changes.memberNo.trim();
            if (!name || !memberNo)
                throw new Error('Roster member name and number are required.');
            if (changes.personType !== undefined && !['student', 'employee', 'unspecified'].includes(changes.personType))
                throw new Error('Invalid person type.');
            const duplicate = (await repository.listMembers(scope)).some((item) => item.id !== memberId && item.name === name && item.memberNo === memberNo);
            if (duplicate)
                throw new Error('Duplicate member in roster.');
            const updated = await repository.updateMember({ ...scope, memberId, changes: {
                    name, memberNo,
                    personType: changes.personType ?? current.personType ?? 'unspecified',
                    groups: changes.groups === undefined ? current.groups : normalizeGroups(changes.groups),
                } });
            if (!updated)
                throw new Error('Member roster record was not found.');
            return updated;
        },
        async archiveMember({ scope, memberId }) {
            if (!await repository.archiveMember({ ...scope, memberId }))
                throw new Error('Member roster record was not found.');
            return { memberId, status: 'archived' };
        },
        async restoreMember({ scope, memberId }) {
            const archived = (await repository.listArchivedMembers(scope)).find((member) => member.id === memberId);
            if (!archived)
                throw new Error('已归档人员不存在。');
            if ((await repository.listMembers(scope)).some((member) => member.memberNo === archived.memberNo))
                throw new Error(`编号 ${archived.memberNo} 已被在册人员占用，请先核对。`);
            if (!await repository.restoreMember({ ...scope, memberId }))
                throw new Error('恢复人员失败，请重试。');
            return { memberId, status: 'active' };
        },
        async unbindMember({ scope, memberId }) {
            const member = (await repository.listMembers(scope)).find((item) => item.id === memberId);
            if (!member)
                throw new Error('Member roster record was not found.');
            if (!member.userId)
                throw new Error('Member record is not bound to WeChat.');
            if (!await repository.unbindMember({ ...scope, memberId, expectedUserId: member.userId }))
                throw new Error('微信绑定已发生变化，请刷新名册后重试。');
            const operatedAt = now().toISOString();
            const logId = idGenerator();
            await repository.saveChangeLog({
                id: logId, organizationId: scope.organizationId, managerId: scope.managerId,
                memberProfileId: memberId, requestId: `admin-unbind-${logId}`, type: 'unbind', action: 'approved',
                before: { name: member.name, memberNo: member.memberNo }, after: { name: member.name, memberNo: member.memberNo },
                operatorId: scope.managerId, operatedAt,
            });
            return { memberId, status: 'unbound' };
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
        async deleteGroup({ scope, groupName }) {
            const name = groupName.trim();
            if (!name)
                throw new Error('Group name is required.');
            const members = (await repository.listMembers(scope)).filter((member) => member.groups.includes(name));
            if (!members.length)
                throw new Error('Group was not found.');
            for (const member of members) {
                const saved = await repository.updateMember({ ...scope, memberId: member.id, changes: { groups: member.groups.filter((group) => group !== name) } });
                if (!saved)
                    throw new Error('群组删除未完成，请重试。');
            }
            return { groupName: name, affectedMembers: members.length };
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
