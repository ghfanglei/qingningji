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

export function createIdentityService(options: IdentityOptions) {
  const claims = new Map<string, string>();
  const bindings = new Map<string, Binding>();
  let nextProfileChangeId = 1;
  const tokenGenerator = options.tokenGenerator ?? (() => crypto.randomUUID());

  return {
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
