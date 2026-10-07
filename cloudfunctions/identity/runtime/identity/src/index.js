"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.createIdentityService = createIdentityService;
function validateRosterImport(input) {
    const existingKeys = new Set(input.existingRoster
        .filter((member) => member.organizationId === input.organizationId)
        .map((member) => `${member.name.trim()}::${member.memberNo.trim()}`));
    const seenKeys = new Set();
    const validRows = [];
    const conflictRows = [];
    const invalidRows = [];
    input.rows.forEach((row, index) => {
        const name = row.name.trim();
        const memberNo = row.memberNo.trim();
        const sourceRow = index + 1;
        if (!name || !memberNo) {
            invalidRows.push({ sourceRow, reason: '姓名和成员编号均为必填项。' });
            return;
        }
        const key = `${name}::${memberNo}`;
        if (existingKeys.has(key)) {
            conflictRows.push({ name, memberNo, sourceRow, reason: '该成员已存在于组织名册中。' });
            return;
        }
        if (seenKeys.has(key)) {
            conflictRows.push({ name, memberNo, sourceRow, reason: '导入文件内存在重复成员。' });
            return;
        }
        seenKeys.add(key);
        validRows.push({ name, memberNo, sourceRow });
    });
    return { validRows, conflictRows, invalidRows };
}
function createIdentityService(options) {
    const claims = new Map();
    const bindings = new Map();
    const memberships = [];
    const importedRoster = [];
    const memberChangeRequests = [];
    const memberChangeLogs = [];
    let nextProfileChangeId = 1;
    let nextMembershipId = 1;
    let nextImportedMemberId = 1;
    let nextMemberChangeRequestId = 1;
    let nextMemberChangeLogId = 1;
    const tokenGenerator = options.tokenGenerator ?? (() => crypto.randomUUID());
    return {
        addGroupMembership(input) {
            if (!input.groupId || !input.memberProfileId || !input.startAt)
                throw new Error('Group, member, and start date are required.');
            if (input.endAt && input.endAt <= input.startAt)
                throw new Error('Membership end date must be later than the start date.');
            const candidateEnd = input.endAt ?? '9999-12-31';
            const overlaps = memberships.some((membership) => {
                if (membership.groupId !== input.groupId || membership.memberProfileId !== input.memberProfileId)
                    return false;
                const existingEnd = membership.endAt ?? '9999-12-31';
                return input.startAt < existingEnd && membership.startAt < candidateEnd;
            });
            if (overlaps)
                throw new Error('Group membership dates overlap with an existing relationship.');
            const membership = { id: `membership-${nextMembershipId++}`, ...input, status: 'active' };
            memberships.push(membership);
            return membership;
        },
        previewRosterImport(input) {
            const importedForManager = importedRoster.filter((member) => member.managerId === input.managerId);
            return validateRosterImport({ ...input, existingRoster: [...input.existingRoster, ...importedForManager] });
        },
        confirmRosterImport(input) {
            const importedForManager = importedRoster.filter((member) => member.managerId === input.managerId);
            const preview = validateRosterImport({ ...input, existingRoster: [...input.existingRoster, ...importedForManager] });
            if (preview.conflictRows.length || preview.invalidRows.length)
                throw new Error('Roster import cannot be confirmed until all conflicts are resolved.');
            const createdMembers = preview.validRows.map(({ name, memberNo, sourceRow }) => ({
                id: `member-import-${nextImportedMemberId++}`,
                organizationId: input.organizationId,
                name,
                memberNo,
                managerId: input.managerId,
                groups: [...new Set((input.rows[sourceRow - 1].groups ?? []).map((group) => group.trim()).filter(Boolean))],
            }));
            importedRoster.push(...createdMembers);
            return { createdMembers };
        },
        listManagedMembers(input) {
            return importedRoster
                .filter((member) => member.organizationId === input.organizationId && member.managerId === input.managerId)
                .map((member) => ({ ...member, groups: [...member.groups] }));
        },
        listManagedGroups(input) {
            const counts = new Map();
            importedRoster
                .filter((member) => member.organizationId === input.organizationId && member.managerId === input.managerId)
                .forEach((member) => member.groups.forEach((group) => counts.set(group, (counts.get(group) ?? 0) + 1)));
            return [...counts.entries()]
                .map(([name, memberCount]) => ({ name, memberCount }))
                .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'));
        },
        submitMemberChangeRequest(input) {
            const member = importedRoster.find((candidate) => candidate.id === input.memberProfileId && candidate.organizationId === input.organizationId && candidate.managerId === input.managerId);
            if (!member || claims.get(member.id) !== input.userId)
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
                id: `member-change-${nextMemberChangeRequestId++}`,
                organizationId: input.organizationId,
                managerId: input.managerId,
                memberProfileId: member.id,
                userId: input.userId,
                type: input.type,
                before: { name: member.name, memberNo: member.memberNo },
                changes,
                reason,
                status: 'pending',
                requestedAt: options.now().toISOString(),
            };
            memberChangeRequests.push(request);
            return { ...request, before: { ...request.before }, changes: { ...request.changes } };
        },
        listMemberChangeRequests(input) {
            return memberChangeRequests
                .filter((request) => request.organizationId === input.organizationId && request.managerId === input.managerId)
                .map((request) => ({ ...request, before: { ...request.before }, changes: { ...request.changes } }));
        },
        reviewMemberChangeRequest(input) {
            const request = memberChangeRequests.find((candidate) => candidate.id === input.requestId && candidate.organizationId === input.organizationId && candidate.managerId === input.managerId);
            if (!request)
                throw new Error('Change request was not found.');
            if (request.status !== 'pending')
                throw new Error('Change request has already been reviewed.');
            const member = importedRoster.find((candidate) => candidate.id === request.memberProfileId && candidate.organizationId === input.organizationId && candidate.managerId === input.managerId);
            if (!member)
                throw new Error('Member roster record was not found.');
            const before = { name: member.name, memberNo: member.memberNo };
            if (input.decision === 'approved' && request.type === 'profile') {
                member.name = request.changes.name ?? member.name;
                member.memberNo = request.changes.memberNo ?? member.memberNo;
            }
            if (input.decision === 'approved' && request.type === 'unbind')
                claims.delete(member.id);
            const after = { name: member.name, memberNo: member.memberNo };
            const operatedAt = options.now().toISOString();
            request.status = input.decision;
            request.reviewerId = input.reviewerId;
            request.reviewedAt = operatedAt;
            const log = {
                id: `member-change-log-${nextMemberChangeLogId++}`,
                organizationId: input.organizationId,
                managerId: input.managerId,
                memberProfileId: member.id,
                requestId: request.id,
                type: request.type,
                action: input.decision,
                before,
                after,
                operatorId: input.reviewerId,
                operatedAt,
            };
            memberChangeLogs.push(log);
            return { ...request, before: { ...request.before }, changes: { ...request.changes } };
        },
        listMemberChangeLogs(input) {
            return memberChangeLogs
                .filter((log) => log.organizationId === input.organizationId && log.managerId === input.managerId)
                .map((log) => ({ ...log, before: { ...log.before }, after: { ...log.after } }));
        },
        claimMember(input) {
            const name = input.name.trim();
            const memberNo = input.memberNo.trim();
            const importedForManager = importedRoster.filter((candidate) => candidate.managerId === input.managerId);
            const member = [...input.roster, ...importedForManager].find((candidate) => candidate.organizationId === input.organizationId && candidate.name.trim() === name && candidate.memberNo.trim() === memberNo);
            if (!member)
                throw new Error('Member roster record was not found.');
            if (claims.has(member.id))
                throw new Error('Member roster record is already claimed.');
            claims.set(member.id, input.userId);
            return { memberProfileId: member.id, userId: input.userId };
        },
        createSuperAdminBinding(input) {
            const token = tokenGenerator();
            bindings.set(token, { ...input, used: false });
            return { token, expiresAt: input.expiresAt };
        },
        consumeSuperAdminBinding(input) {
            const binding = bindings.get(input.token);
            if (!binding || binding.used || new Date(binding.expiresAt) <= options.now()) {
                throw new Error('Binding token is invalid or already used.');
            }
            binding.used = true;
            return { userId: input.userId, organizationId: binding.organizationId, role: 'super_admin' };
        },
        requestProfileChange(input) {
            if (Object.keys(input.changes).length === 0)
                throw new Error('Profile changes are required.');
            return {
                id: `profile-change-${nextProfileChangeId++}`,
                ...input,
                status: 'pending',
                requestedAt: options.now().toISOString(),
            };
        },
    };
}
