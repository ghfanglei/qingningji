import { createCloudBaseAttendanceContextResolver } from './cloudbase-context-resolver.ts';
import { createCloudBaseAttendanceRepository, type AttendanceCloudDatabase } from './cloudbase-repository.ts';
import { createAttendanceManagerCommandHandler } from './persistent-manager-command-handler.ts';
import { createPersistentAttendanceService } from './persistent-service.ts';
import { createAttendanceParticipantEntry } from './participant-entry.ts';
import { createBeaconActivityResolver } from './beacon-activity-resolver.ts';

type CloudSdk = {
  DYNAMIC_CURRENT_ENV?: unknown;
  init(options: { env?: unknown }): void;
  database(): AttendanceCloudDatabase;
  getWXContext(): { OPENID?: string };
};

type AttendanceCloudEvent = Record<string, unknown> & {
  command?: unknown;
  input?: unknown;
  organizationId?: unknown;
};

function commandFrom(event: AttendanceCloudEvent) {
  if (typeof event.command !== 'string' || !event.command) throw new Error('Attendance command is required.');
  return event.command;
}

function inputFrom(event: AttendanceCloudEvent) {
  const reserved = new Set(['command', 'input', 'openId', 'organizationId', 'managerId']);
  const flatInput = Object.fromEntries(Object.entries(event).filter(([key]) => !reserved.has(key)));
  if (event.input === undefined) return flatInput;
  if (!event.input || typeof event.input !== 'object' || Array.isArray(event.input)) throw new Error('Attendance command input must be an object.');
  return { ...flatInput, ...(event.input as Record<string, unknown>) };
}

export function createAttendanceCloudFunction({
  cloud,
  now = () => new Date(),
}: {
  cloud: CloudSdk;
  now?: () => Date;
}) {
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const database = cloud.database();
  const repository = createCloudBaseAttendanceRepository({ database, now });
  const service = createPersistentAttendanceService({ repository });
  const participantEntry = createAttendanceParticipantEntry({ database, now });
  const handler = createAttendanceManagerCommandHandler({ service, now });
  const resolveContext = createCloudBaseAttendanceContextResolver({ database, now });
  const beaconActivity = createBeaconActivityResolver({ database, now });

  return async function main(event: AttendanceCloudEvent) {
    const openId = cloud.getWXContext().OPENID;
    if (!openId) throw new Error('A trusted WeChat identity is required.');
    const command = commandFrom(event);
    const input = inputFrom(event);
    const organizationId = typeof event.organizationId === 'string' && event.organizationId ? event.organizationId : undefined;
    if (command === 'attendance.beacon-discovery-config') return beaconActivity.discoveryConfig();
    if (command === 'attendance.resolve-beacon') return beaconActivity.resolve(input);
    if (command === 'attendance.entry-context') {
      const activityId = typeof input.activityId === 'string' && input.activityId.trim() ? input.activityId.trim() : undefined;
      if (!organizationId || !activityId) throw new Error('Organization and activity are required.');
      const activity = await repository.findPublicActivity({ organizationId, activityId });
      if (!activity) throw new Error('Activity was not found.');
      return {
        organizationId: activity.organizationId,
        activityId: activity.id,
        name: activity.name,
        startAt: activity.startAt,
        endAt: activity.endAt,
        location: activity.location,
        entryMode: activity.entryMode,
        status: activity.status,
      };
    }
    if (command === 'attendance.check-in') {
      if (!organizationId) throw new Error('Organization is required.');
      return participantEntry.checkIn({
        openId,
        organizationId,
        activityId: typeof input.activityId === 'string' ? input.activityId : '',
        name: typeof input.name === 'string' ? input.name : '',
        unit: typeof input.unit === 'string' ? input.unit : '',
        memberNo: typeof input.memberNo === 'string' ? input.memberNo : '',
        uuid: input.uuid,
        major: input.major,
        minor: input.minor,
      });
    }
    const context = await resolveContext(openId, organizationId);
    if (!context) throw new Error('An authorized administrator workspace is required.');
    return handler.handle({ context, command, input });
  };
}
