export type AuthorizationGrant = {
  userId: string;
  organizationId: string;
  role: 'super_admin' | 'admin' | 'member';
  status: 'active' | 'revoked';
  effectiveFrom: string;
  effectiveTo?: string;
  permissionCodes: string[];
  groupIds?: string[];
};

export type AuthorizationRequest = {
  userId: string;
  organizationId: string;
  on: string;
  requiredPermission?: string;
  targetGroupId?: string;
  grants: AuthorizationGrant[];
};

export class AuthorizationError extends Error {}

function isEffective(grant: AuthorizationGrant, on: string): boolean {
  return grant.status === 'active' && grant.effectiveFrom <= on && (!grant.effectiveTo || on <= grant.effectiveTo);
}

export function authorize(request: AuthorizationRequest): AuthorizationGrant {
  const organizationGrants = request.grants.filter((grant) => grant.userId === request.userId && grant.organizationId === request.organizationId);
  if (organizationGrants.length === 0) {
    throw new AuthorizationError('Authorization rejected: organization does not match.');
  }

  const grant = organizationGrants.find((candidate) => isEffective(candidate, request.on));
  if (!grant) {
    throw new AuthorizationError('Authorization rejected: no active authorization.');
  }

  if (grant.role === 'super_admin') return grant;
  if (request.requiredPermission && !grant.permissionCodes.includes(request.requiredPermission)) {
    throw new AuthorizationError('Authorization rejected: permission is not granted.');
  }
  if (request.targetGroupId && !grant.groupIds?.includes(request.targetGroupId)) {
    throw new AuthorizationError('Authorization rejected: group scope does not include the target.');
  }
  return grant;
}
