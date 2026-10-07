type Grant = { role: 'super_admin' | 'admin' | 'member'; status: 'active' | 'revoked'; effectiveFrom: string; effectiveTo?: string };
type OrganizationSession = { id: string; name: string; memberProfileId: string; grants: Grant[] };

export function getMiniProgramSession(input: { organizations: OrganizationSession[]; selectedOrganizationId?: string; on: string }) {
  const organization = input.organizations.find((item) => item.id === input.selectedOrganizationId) ?? input.organizations[0];
  if (!organization) return { screen: 'claim' as const, mode: 'member' as const, canEnterManagement: false };
  const canEnterManagement = organization.grants.some((grant) => grant.status === 'active' && grant.role !== 'member' && grant.effectiveFrom <= input.on && (!grant.effectiveTo || input.on <= grant.effectiveTo));
  return { screen: 'today' as const, mode: 'member' as const, canEnterManagement, organization };
}
