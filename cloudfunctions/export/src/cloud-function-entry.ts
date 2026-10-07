import { createCloudBaseExportContextResolver } from './cloudbase-context-resolver.ts';
import { createCloudBaseManagerExportSources, type ExportCloudDatabase } from './cloudbase-sources.ts';
import { createExportCommandHandler } from './command-handler.ts';
import { createManagerExportQueryService } from './manager-query.ts';

type CloudSdk = {
  DYNAMIC_CURRENT_ENV?: unknown;
  init(options: { env?: unknown }): void;
  database(): ExportCloudDatabase;
  getWXContext(): { OPENID?: string; FROM_OPENID?: string; FROM_APPID?: string };
};

type ExportCloudEvent = Record<string, unknown> & {
  command?: unknown;
  input?: unknown;
  organizationId?: unknown;
};

function commandFrom(event: ExportCloudEvent) {
  if (typeof event.command !== 'string' || !event.command) throw new Error('Export command is required.');
  return event.command;
}

function inputFrom(event: ExportCloudEvent) {
  const reserved = new Set(['command', 'input', 'openId', 'organizationId', 'managerId']);
  const flatInput = Object.fromEntries(Object.entries(event).filter(([key]) => !reserved.has(key)));
  if (event.input === undefined) return flatInput;
  if (!event.input || typeof event.input !== 'object' || Array.isArray(event.input)) throw new Error('Export command input must be an object.');
  return { ...flatInput, ...(event.input as Record<string, unknown>) };
}

export function createExportCloudFunction({ cloud, now = () => new Date() }: { cloud: CloudSdk; now?: () => Date }) {
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const database = cloud.database();
  const service = createManagerExportQueryService({ sources: createCloudBaseManagerExportSources({ database }), now });
  const handler = createExportCommandHandler({ service, now });
  const resolveContext = createCloudBaseExportContextResolver({ database, now });

  return async function main(event: ExportCloudEvent) {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.FROM_APPID
      ? wxContext.FROM_APPID === 'wxab3ada00206265b7' && wxContext.FROM_OPENID
      : wxContext.OPENID;
    if (!openId) throw new Error('A trusted WeChat identity is required.');
    const organizationId = typeof event.organizationId === 'string' && event.organizationId ? event.organizationId : undefined;
    const context = await resolveContext(openId, organizationId);
    if (!context) throw new Error('An authorized administrator workspace is required.');
    return handler.handle({ context, command: commandFrom(event), input: inputFrom(event) });
  };
}
