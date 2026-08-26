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

type RosterImportRow = { name: string; memberNo: string };

export function createIdentityService(options: IdentityOptions) {
  const claims = new Map<string, string>();
  const bindings = new Map<string, Binding>();
  let nextProfileChangeId = 1;
  const tokenGenerator = options.tokenGenerator ?? (() => crypto.randomUUID());

  return {
    previewRosterImport(input: { organizationId: string; rows: RosterImportRow[]; existingRoster: RosterMember[] }) {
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
    },

    claimMember(input: {
      userId: string;
      organizationId: string;
      name: string;
      memberNo: string;
      roster: RosterMember[];
    }) {
      const member = input.roster.find(
        (candidate) => candidate.organizationId === input.organizationId && candidate.name === input.name && candidate.memberNo === input.memberNo,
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
