export type MemberContext = { kind: 'member'; userId: string; organizationId: string; memberProfileId: string; grants: unknown[] };
export type ManagerContext = { kind: 'manager'; userId: string; organizationId: string; grants: unknown[] };
export type TrustedTaskContext = MemberContext | ManagerContext;
export type TaskWorkspaceSelection = { organizationId?: string; managerId?: string };
type CommandHandler<Context extends TrustedTaskContext> = { handle(request: { context: Context; command: string; input: Record<string, unknown> }): unknown };
type TrustedContext = TrustedTaskContext;

function isPromise<T>(value: T | Promise<T>): value is Promise<T> {
  return Boolean(value && typeof (value as Promise<T>).then === 'function');
}

export function createTaskCloudCommandRouter(options: {
  resolveContext: (openId: string, selection: TaskWorkspaceSelection) => TrustedContext | undefined | Promise<TrustedContext | undefined>;
  memberHandler: CommandHandler<MemberContext>;
  managerHandler: CommandHandler<ManagerContext>;
}) {
  function route(context: TrustedContext | undefined, event: { command: string; input?: Record<string, unknown> }) {
    if (!context) throw new Error('Authenticated task context was not found.');
    const request = { context, command: event.command, input: event.input ?? {} };
    return context.kind === 'member'
      ? options.memberHandler.handle(request)
      : options.managerHandler.handle(request);
  }

  return {
    handle(event: { openId: string; organizationId?: string; managerId?: string; command: string; input?: Record<string, unknown> }) {
      const selection = {
        ...(event.organizationId ? { organizationId: event.organizationId } : {}),
        ...(event.managerId ? { managerId: event.managerId } : {}),
      };
      const context = options.resolveContext(event.openId, selection);
      return isPromise(context)
        ? context.then((resolved) => route(resolved, event))
        : route(context, event);
    },
  };
}
