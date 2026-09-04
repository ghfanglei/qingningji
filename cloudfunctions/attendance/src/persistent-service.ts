import type {
  ActivityEntryMode,
  ActivityParticipantSnapshot,
  AttendanceRepository,
  AttendanceScope,
  StoredActivity,
} from './repository.ts';

export type CreateRosterActivityInput = {
  id: string;
  name: string;
  startAt: string;
  endAt: string;
  location: string;
  groupName: string;
  entryMode?: ActivityEntryMode;
  deviceId?: string;
  participants: ActivityParticipantSnapshot[];
};

function validDate(value: string) {
  return Number.isFinite(Date.parse(value));
}

function validateSchedule(input: CreateRosterActivityInput) {
  if (!validDate(input.startAt)) throw new Error('Activity start time is invalid.');
  if (!validDate(input.endAt) || Date.parse(input.endAt) <= Date.parse(input.startAt)) {
    throw new Error('Activity end time must be later than the start time.');
  }
}

function validateParticipants(participants: ActivityParticipantSnapshot[]) {
  const seen = new Set<string>();
  for (const participant of participants) {
    if (seen.has(participant.memberProfileId)) throw new Error('Duplicate participant is not allowed.');
    seen.add(participant.memberProfileId);
  }
}

export function createPersistentAttendanceService({ repository }: { repository: AttendanceRepository }) {
  return {
    async createRosterActivity(input: { scope: AttendanceScope; activity: CreateRosterActivityInput }) {
      validateSchedule(input.activity);
      validateParticipants(input.activity.participants);
      const activity: StoredActivity = {
        id: input.activity.id,
        ...input.scope,
        name: input.activity.name,
        startAt: input.activity.startAt,
        endAt: input.activity.endAt,
        location: input.activity.location,
        groupName: input.activity.groupName,
        entryMode: input.activity.entryMode ?? 'roster',
        ...(input.activity.deviceId ? { deviceId: input.activity.deviceId } : {}),
        status: 'published',
      };
      return repository.publishRosterActivity({ activity, participants: input.activity.participants });
    },

    async updateRosterActivity(input: { scope: AttendanceScope; activity: CreateRosterActivityInput }) {
      const existing = await repository.findActivity({ ...input.scope, activityId: input.activity.id });
      if (!existing) throw new Error('Activity was not found in this administrator workspace.');
      validateSchedule(input.activity);
      validateParticipants(input.activity.participants);
      const updatedActivity: StoredActivity = {
        ...existing,
        name: input.activity.name,
        startAt: input.activity.startAt,
        endAt: input.activity.endAt,
        location: input.activity.location,
        groupName: input.activity.groupName,
        entryMode: input.activity.entryMode ?? existing.entryMode,
        ...(input.activity.deviceId ? { deviceId: input.activity.deviceId } : {}),
      };
      if (!input.activity.deviceId) delete updatedActivity.deviceId;
      return repository.publishRosterActivity({
        activity: updatedActivity,
        participants: input.activity.participants,
      });
    },

    async deleteActivity(scope: AttendanceScope, activityId: string) {
      return { deleted: await repository.deleteActivity({ ...scope, activityId }) };
    },

    listActivities(scope: AttendanceScope) {
      return repository.listActivities(scope);
    },

    listAttendance(scope: AttendanceScope, activityId: string) {
      return repository.listAttendanceRecords({ ...scope, activityId });
    },
  };
}
