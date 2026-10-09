type WebContext = { hasWebAccess: boolean; role: 'super_admin' | 'admin' | 'member'; permissions: string[] };

export type WebSession = WebContext & {
  displayName: string;
  organizationName: string;
  organizationId: string;
  managerId: string;
  memberNo?: string;
};

type Organization = { id: string; name: string; role: 'super_admin' | 'admin'; permissions: string[]; displayName: string };

export class AuthRequestError extends Error {
  readonly status: number;
  constructor(status: number, message: string) { super(message); this.status = status; }
}

export async function waitForWebLoginConfirmation(options: {
  expiresAt: string;
  poll: () => Promise<{ status: string }>;
  wait: () => Promise<void>;
  now: () => number;
  isCurrent: () => boolean;
  onStatus: (message: string) => void;
}): Promise<'confirmed' | 'expired' | 'cancelled'> {
  while (options.isCurrent() && options.now() < Date.parse(options.expiresAt)) {
    await options.wait();
    if (!options.isCurrent()) return 'cancelled';
    try {
      if ((await options.poll()).status === 'confirmed') return 'confirmed';
      options.onStatus('等待小程序确认登录…');
    } catch (error) {
      if (error instanceof AuthRequestError && error.status >= 400 && error.status < 500) throw error;
      options.onStatus('连接暂时不稳定，正在重试…');
    }
  }
  return options.isCurrent() ? 'expired' : 'cancelled';
}

export function webSessionFromResponse(value: { userId: string; organizations: Organization[]; memberOrganizations?: Array<{ id: string; memberNo: string }> }): WebSession | undefined {
  const organization = value.organizations.find((item) => item.role === 'super_admin') ?? value.organizations.find((item) => item.role === 'admin');
  if (!organization || !value.userId || !organization.id) return undefined;
  const memberNo = value.memberOrganizations?.find((item) => item.id === organization.id)?.memberNo?.trim();
  return {
    hasWebAccess: true,
    role: organization.role,
    permissions: Array.isArray(organization.permissions) ? organization.permissions.filter((item) => typeof item === 'string') : [],
    displayName: organization.displayName || '管理员',
    organizationName: organization.name || '当前组织',
    organizationId: organization.id,
    managerId: value.userId,
    ...(memberNo ? { memberNo } : {}),
  };
}

export function memberNoText(session: WebSession): string {
  return session.memberNo ? `学号 / 工号：${session.memberNo}` : '';
}

export function routeAfterSignIn(session: WebSession, currentHash: string): string {
  if (session.role === 'super_admin' && (currentHash === '#/claim' || currentHash === '#/apply')) return '#/members';
  return currentHash || '#/members';
}
