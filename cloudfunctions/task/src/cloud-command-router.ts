type MemberContext = { kind: 'member'; userId: string; organizationId: string; memberProfileId: string; grants: unknown[] };
type ManagerContext = { kind: 'manager'; userId: string; organizationId: string; grants: unknown[] };
type TrustedContext = MemberContext | ManagerContext;
type CommandHandler = { handle(request: { context: TrustedContext; command: string; input: Record<string, unknown> }): unknown };

export function createTaskCloudCommandRouter(options: {
  resolveContext: (openId: string) => TrustedContext | undefined;
  memberHandler: CommandHandler;
  managerHandler: CommandHandler;
}) {
  return {
    handle(event: { openId: string; command: string; input?: Record<string, unknown> }) {
      const context = options.resolveContext(event.openId);
      if (!context) throw new Error('Authenticated task context was not found.');
      const request = { context, command: event.command, input: event.input ?? {} };
      return context.kind === 'member'
        ? options.memberHandler.handle(request)
        : options.managerHandler.handle(request);
    },
  };
}
