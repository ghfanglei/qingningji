import { createDeviceManagerCommandHandler } from './manager-command-handler.ts';
import type { createDeviceService } from './index.ts';

type CloudSdk = { DYNAMIC_CURRENT_ENV?: unknown; init(options: { env?: unknown }): void; getWXContext(): { OPENID?: string } };
type Context = { userId: string; organizationId: string; grants: { userId: string; organizationId: string; role: 'super_admin' | 'admin' | 'member'; status: string }[] };

export function createDeviceCloudFunction({ cloud, service, resolveContext }: { cloud: CloudSdk; service: ReturnType<typeof createDeviceService>; resolveContext: (openId: string, organizationId?: string) => Promise<Context | undefined> }) {
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const handler = createDeviceManagerCommandHandler({ service });
  return async function main(event: Record<string, unknown>) {
    const openId = cloud.getWXContext().OPENID;
    if (!openId) throw new Error('A trusted WeChat identity is required.');
    if (typeof event.command !== 'string' || !event.command) throw new Error('Device command is required.');
    const input = event.input && typeof event.input === 'object' && !Array.isArray(event.input) ? event.input as Record<string, unknown> : Object.fromEntries(Object.entries(event).filter(([key]) => !['command', 'input', 'organizationId'].includes(key)));
    const organizationId = typeof event.organizationId === 'string' && event.organizationId ? event.organizationId : undefined;
    const context = await resolveContext(openId, organizationId);
    if (!context) throw new Error('An authorized administrator workspace is required.');
    return handler.handle({ context, command: event.command, input });
  };
}
