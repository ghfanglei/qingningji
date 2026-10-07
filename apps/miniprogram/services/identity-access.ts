type Organization = {
  memberProfileId?: string;
  memberWorkspaces?: unknown[];
  grants?: Array<{ role: string }>;
};

export const isSuperAdministrator = (organizations: Organization[] = []) =>
  organizations.some((organization) => organization.grants?.some((grant) => grant.role === 'super_admin'));

export const needsRosterClaim = (organizations: Organization[] = []) =>
  !isSuperAdministrator(organizations) && !organizations.some((organization) =>
    Boolean(organization.memberProfileId || organization.memberWorkspaces?.length));
