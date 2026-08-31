import { authorize, type AuthorizationGrant } from '../../_shared/src/authorize.ts';
import type { ExportKind, createManagerExportQueryService } from './manager-query.ts';

type ManagerExportQueryService = ReturnType<typeof createManagerExportQueryService>;
type Clock = () => Date;
type ExportContext = { userId: string; organizationId: string; grants: AuthorizationGrant[] };
type ExportRequest = { context: ExportContext; command: string; input: Record<string, unknown> };

function exportKindFrom(input: Record<string, unknown>): ExportKind {
  if (input.kind === 'members' || input.kind === 'tasks' || input.kind === 'submissions' || input.kind === 'attendance') return input.kind;
  throw new Error('Export kind is not supported.');
}

function optionalActivityId(input: Record<string, unknown>, kind: ExportKind) {
  if (kind !== 'attendance') return undefined;
  if (typeof input.activityId !== 'string' || !input.activityId) throw new Error('activityId is required.');
  return input.activityId;
}

export function createExportCommandHandler(options: { service: ManagerExportQueryService; now: Clock }) {
  return {
    async handle(request: ExportRequest) {
      if (request.command !== 'export.query') throw new Error('Export command is not supported.');
      authorize({
        userId: request.context.userId,
        organizationId: request.context.organizationId,
        on: options.now().toISOString().slice(0, 10),
        requiredPermission: 'export.manage',
        grants: request.context.grants,
      });
      const kind = exportKindFrom(request.input);
      const activityId = optionalActivityId(request.input, kind);
      return options.service.query({
        scope: { organizationId: request.context.organizationId, managerId: request.context.userId },
        kind,
        ...(activityId ? { activityId } : {}),
      });
    },
  };
}
