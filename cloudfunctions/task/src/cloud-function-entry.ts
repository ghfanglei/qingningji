import { createTaskCloudCommandRouter } from './cloud-command-router.ts';
import { createCloudBaseTaskContextResolver } from './cloudbase-context-resolver.ts';
import { createCloudBaseTaskRepository, type CloudBaseDatabase } from './cloudbase-repository.ts';
import { createPersistentTaskManagerCommandHandler } from './persistent-manager-command-handler.ts';
import { createPersistentTaskMemberCommandHandler } from './persistent-member-command-handler.ts';
import { createPersistentTaskService } from './persistent-task-service.ts';
import { createParticipantValidator } from './participant-validator.ts';

type CloudSdk = {
  DYNAMIC_CURRENT_ENV?: unknown;
  init(options: { env?: unknown }): void;
  database(): CloudBaseDatabase;
  getWXContext(): { OPENID?: string; FROM_OPENID?: string; FROM_APPID?: string };
  getTempFileURL?(input: { fileList: string[] }): Promise<{ fileList: Array<{ tempFileURL?: string }> }>;
};

type TaskCloudEvent = Record<string, unknown> & {
  command?: unknown;
  input?: unknown;
  organizationId?: unknown;
  managerId?: unknown;
};

function commandFrom(event: TaskCloudEvent) {
  if (typeof event.command !== 'string' || !event.command) throw new Error('Task command is required.');
  return event.command;
}

function inputFrom(event: TaskCloudEvent) {
  const reserved = new Set(['command', 'input', 'openId', 'organizationId', 'managerId']);
  const flatInput = Object.fromEntries(Object.entries(event).filter(([key]) => !reserved.has(key)));
  if (event.input === undefined) return flatInput;
  if (!event.input || typeof event.input !== 'object' || Array.isArray(event.input)) throw new Error('Task command input must be an object.');
  return { ...flatInput, ...(event.input as Record<string, unknown>) };
}

export function createTaskCloudFunction({
  cloud,
  now = () => new Date(),
}: {
  cloud: CloudSdk;
  now?: () => Date;
}) {
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const database = cloud.database();
  const service = createPersistentTaskService({ repository: createCloudBaseTaskRepository({ database, now }), now });
  const router = createTaskCloudCommandRouter({
    resolveContext: createCloudBaseTaskContextResolver({ database, now }),
    memberHandler: createPersistentTaskMemberCommandHandler({ service, now, getTempFileURL: cloud.getTempFileURL?.bind(cloud) }),
    managerHandler: createPersistentTaskManagerCommandHandler({ service, now, validateParticipants: createParticipantValidator(database) }),
  });

  return async function main(event: TaskCloudEvent) {
    const wxContext = cloud.getWXContext();
    const openId = wxContext.FROM_APPID
      ? wxContext.FROM_APPID === 'wxab3ada00206265b7' && wxContext.FROM_OPENID
      : wxContext.OPENID;
    if (!openId) throw new Error('A trusted WeChat identity is required.');
    return router.handle({
      openId,
      command: commandFrom(event),
      input: inputFrom(event),
      ...(typeof event.organizationId === 'string' && event.organizationId ? { organizationId: event.organizationId } : {}),
      ...(typeof event.managerId === 'string' && event.managerId ? { managerId: event.managerId } : {}),
    });
  };
}
