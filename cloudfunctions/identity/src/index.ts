type RosterMember = {
  id: string;
  organizationId: string;
  name: string;
  memberNo: string;
};

type Clock = () => Date;

type IdentityOptions = {
  now: Clock;
  tokenGenerator?: () => string;
};

type Binding = {
  organizationId: string;
  expiresAt: string;
  used: boolean;
};

type RosterImportRow = { name: string; memberNo: string; groups?: string[] };
type ImportedRosterMember = RosterMember & { managerId?: string; groups: string[] };
type GroupMembership = { id: string; groupId: string; memberProfileId: string; startAt: string; endAt?: string; status: 'active' };

function validateRosterImport(input: { organizationId: string; rows: RosterImportRow[]; existingRoster: RosterMember[] }) {
  const existingKeys = new Set(
    input.existingRoster
      .filter((member) => member.organizationId === input.organizationId)
      .map((member) => `${member.name.trim()}::${member.memberNo.trim()}`),
  );
  const seenKeys = new Set<string>();
  const validRows: Array<{ name: string; memberNo: string; sourceRow: number }> = [];
  const conflictRows: Array<{ name: string; memberNo: string; sourceRow: number; reason: string }> = [];
  const invalidRows: Array<{ sourceRow: number; reason: string }> = [];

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

export function createIdentityService(options: IdentityOptions) {
  const claims = new Map<string, string>();
  const bindings = new Map<string, Binding>();
  const memberships: GroupMembership[] = [];
  const importedRoster: ImportedRosterMember[] = [];
  let nextProfileChangeId = 1;
  let nextMembershipId = 1;
  let nextImportedMemberId = 1;
  const tokenGenerator = options.tokenGenerator ?? (() => crypto.randomUUID());

  return {
    addGroupMembership(input: { groupId: string; memberProfileId: string; startAt: string; endAt?: string }) {
      if (!input.groupId || !input.memberProfileId || !input.startAt) throw new Error('Group, member, and start date are required.');
      if (input.endAt && input.endAt <= input.startAt) throw new Error('Membership end date must be later than the start date.');
      const candidateEnd = input.endAt ?? '9999-12-31';
      const overlaps = memberships.some((membership) => {
        if (membership.groupId !== input.groupId || membership.memberProfileId !== input.memberProfileId) return false;
        const existingEnd = membership.endAt ?? '9999-12-31';
        return input.startAt < existingEnd && membership.startAt < candidateEnd;
      });
      if (overlaps) throw new Error('Group membership dates overlap with an existing relationship.');
      const membership: GroupMembership = { id: `membership-${nextMembershipId++}`, ...input, status: 'active' };
      memberships.push(membership);
      return membership;
    },

    previewRosterImport(input: { organizationId: string; managerId?: string; rows: RosterImportRow[]; existingRoster: RosterMember[] }) {
      const importedForManager = importedRoster.filter((member) => member.managerId === input.managerId);
      return validateRosterImport({ ...input, existingRoster: [...input.existingRoster, ...importedForManager] });
    },

    confirmRosterImport(input: { organizationId: string; managerId?: string; rows: RosterImportRow[]; existingRoster: RosterMember[] }) {
      const importedForManager = importedRoster.filter((member) => member.managerId === input.managerId);
      const preview = validateRosterImport({ ...input, existingRoster: [...input.existingRoster, ...importedForManager] });
      if (preview.conflictRows.length || preview.invalidRows.length) throw new Error('Roster import cannot be confirmed until all conflicts are resolved.');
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

    listManagedMembers(input: { organizationId: string; managerId?: string }) {
      return importedRoster
        .filter((member) => member.organizationId === input.organizationId && member.managerId === input.managerId)
        .map((member) => ({ ...member, groups: [...member.groups] }));
    },

    listManagedGroups(input: { organizationId: string; managerId?: string }) {
      const counts = new Map<string, number>();
      importedRoster
        .filter((member) => member.organizationId === input.organizationId && member.managerId === input.managerId)
        .forEach((member) => member.groups.forEach((group) => counts.set(group, (counts.get(group) ?? 0) + 1)));
      return [...counts.entries()]
        .map(([name, memberCount]) => ({ name, memberCount }))
        .sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'));
    },

    claimMember(input: {
      userId: string;
      managerId?: string;
      organizationId: string;
      name: string;
      memberNo: string;
      roster: RosterMember[];
    }) {
      const name = input.name.trim();
      const memberNo = input.memberNo.trim();
      const importedForManager = importedRoster.filter((candidate) => candidate.managerId === input.managerId);
      const member = [...input.roster, ...importedForManager].find(
        (candidate) => candidate.organizationId === input.organizationId && candidate.name.trim() === name && candidate.memberNo.trim() === memberNo,
      );
      if (!member) throw new Error('Member roster record was not found.');
      if (claims.has(member.id)) throw new Error('Member roster record is already claimed.');
      claims.set(member.id, input.userId);
      return { memberProfileId: member.id, userId: input.userId };
    },

    createSuperAdminBinding(input: { organizationId: string; expiresAt: string }) {
      const token = tokenGenerator();
      bindings.set(token, { ...input, used: false });
      return { token, expiresAt: input.expiresAt };
    },

    consumeSuperAdminBinding(input: { token: string; userId: string }) {
      const binding = bindings.get(input.token);
      if (!binding || binding.used || new Date(binding.expiresAt) <= options.now()) {
        throw new Error('Binding token is invalid or already used.');
      }
      binding.used = true;
      return { userId: input.userId, organizationId: binding.organizationId, role: 'super_admin' as const };
    },

    requestProfileChange(input: { memberProfileId: string; userId: string; changes: Record<string, string> }) {
      if (Object.keys(input.changes).length === 0) throw new Error('Profile changes are required.');
      return {
        id: `profile-change-${nextProfileChangeId++}`,
        ...input,
        status: 'pending' as const,
        requestedAt: options.now().toISOString(),
      };
    },
  };
}
