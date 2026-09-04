import { authorize, type AuthorizationGrant } from '../../_shared/src/authorize.ts';
import { createPersistentAttendanceService, type CreateRosterActivityInput } from './persistent-service.ts';
import type { ActivityParticipantSnapshot } from './repository.ts';

type PersistentAttendanceService = ReturnType<typeof createPersistentAttendanceService>;
type Clock = () => Date;
type ManagerContext = { userId: string; organizationId: string; grants: AuthorizationGrant[] };
type ManagerRequest = { context: ManagerContext; command: string; input: Record<string, unknown> };

function requiredString(input: Record<string, unknown>, name: string) {
  const value = input[name];
  if (typeof value !== 'string' || !value.trim()) throw new Error(`${name} is required.`);
  return value.trim();
}

function participantFrom(value: unknown): ActivityParticipantSnapshot {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('participants are invalid.');
  const input = value as Record<string, unknown>;
  return {
    memberProfileId: requiredString(input, 'memberProfileId'),
    memberName: requiredString(input, 'memberName'),
    memberNo: requiredString(input, 'memberNo'),
    groupName: requiredString(input, 'groupName'),
  };
}

function activityFrom(input: Record<string, unknown>): CreateRosterActivityInput {
  if (!Array.isArray(input.participants)) throw new Error('participants are required.');
  return {
    id: requiredString(input, 'id'),
    name: requiredString(input, 'name'),
    startAt: requiredString(input, 'startAt'),
    endAt: requiredString(input, 'endAt'),
    location: requiredString(input, 'location'),
    groupName: requiredString(input, 'groupName'),
    entryMode: entryModeFrom(input.entryMode),
    ...(typeof input.deviceId === 'string' && input.deviceId.trim() ? { deviceId: input.deviceId.trim() } : {}),
    participants: input.participants.map(participantFrom),
  };
}

function entryModeFrom(value: unknown): CreateRosterActivityInput['entryMode'] {
  if (value === undefined || value === '') return undefined;
  if (value === 'roster' || value === 'self_registration' || value === 'guest') return value;
  throw new Error('entryMode is invalid.');
}

export function createAttendanceManagerCommandHandler(options: { service: PersistentAttendanceService; now: Clock }) {
  function authorizeManager(context: ManagerContext, requiredPermission: string) {
    authorize({
      userId: context.userId,
      organizationId: context.organizationId,
      on: options.now().toISOString().slice(0, 10),
      requiredPermission,
      grants: context.grants,
    });
  }

  return {
    async handle(request: ManagerRequest) {
      const scope = { organizationId: request.context.organizationId, managerId: request.context.userId };
      switch (request.command) {
        case 'activity.create':
          authorizeManager(request.context, 'activity.manage');
          return options.service.createRosterActivity({ scope, activity: activityFrom(request.input) });
        case 'activity.update': {
          authorizeManager(request.context, 'activity.manage');
          const activityId = requiredString(request.input, 'activityId');
          return options.service.updateRosterActivity({ scope, activity: activityFrom({ ...request.input, id: activityId }) });
        }
        case 'activity.delete':
          authorizeManager(request.context, 'activity.manage');
          return options.service.deleteActivity(scope, requiredString(request.input, 'activityId'));
        case 'activity.list':
          authorizeManager(request.context, 'activity.manage');
          return options.service.listActivities(scope);
        case 'activity.attendance':
          authorizeManager(request.context, 'attendance.manage');
          return options.service.listAttendance(scope, requiredString(request.input, 'activityId'));
        default:
          throw new Error('Attendance manager command is not supported.');
      }
    },
  };
}
