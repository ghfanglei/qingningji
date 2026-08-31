export type AttendanceScope = { organizationId: string; managerId: string };
export type ActivityStatus = 'draft' | 'published' | 'in_progress' | 'ended' | 'cancelled';
export type AttendanceStatus = 'pending' | 'checked_in' | 'late_pending_review' | 'late' | 'leave_pending_review' | 'approved_leave' | 'rejected' | 'absent' | 'revoked';

export type StoredActivity = AttendanceScope & {
  id: string;
  name: string;
  startAt: string;
  endAt: string;
  location: string;
  groupName: string;
  deviceId?: string;
  status: ActivityStatus;
};

export type ActivityParticipantSnapshot = {
  memberProfileId: string;
  memberName: string;
  memberNo: string;
  groupName: string;
};

export type StoredAttendanceRecord = AttendanceScope & {
  id: string;
  activityId: string;
  activityName: string;
  activityDate: string;
  location: string;
  groupName: string;
  memberProfileId: string;
  memberName: string;
  memberNo: string;
  status: AttendanceStatus;
  checkedAt?: string;
  method?: string;
};

export type AttendanceRepository = {
  publishRosterActivity(input: { activity: StoredActivity; participants: ActivityParticipantSnapshot[] }): Promise<{ activity: StoredActivity; records: StoredAttendanceRecord[] }>;
  findActivity(input: AttendanceScope & { activityId: string }): Promise<StoredActivity | undefined>;
  deleteActivity(input: AttendanceScope & { activityId: string }): Promise<boolean>;
  listActivities(scope: AttendanceScope): Promise<StoredActivity[]>;
  listAttendanceRecords(input: AttendanceScope & { activityId: string }): Promise<StoredAttendanceRecord[]>;
};

function cloneActivity(activity: StoredActivity) {
  return { ...activity };
}

function cloneRecord(record: StoredAttendanceRecord) {
  return { ...record };
}

function attendanceRecord(activity: StoredActivity, participant: ActivityParticipantSnapshot): StoredAttendanceRecord {
  return {
    id: `${activity.id}:${participant.memberProfileId}`,
    activityId: activity.id,
    organizationId: activity.organizationId,
    managerId: activity.managerId,
    activityName: activity.name,
    activityDate: activity.startAt.slice(0, 10),
    location: activity.location,
    groupName: participant.groupName || activity.groupName,
    memberProfileId: participant.memberProfileId,
    memberName: participant.memberName,
    memberNo: participant.memberNo,
    status: 'pending',
  };
}

export function createInMemoryAttendanceRepository(): AttendanceRepository {
  const activities = new Map<string, StoredActivity>();
  const records = new Map<string, StoredAttendanceRecord>();

  return {
    async publishRosterActivity({ activity, participants }) {
      const existing = activities.get(activity.id);
      if (existing && (existing.organizationId !== activity.organizationId || existing.managerId !== activity.managerId)) {
        throw new Error('An activity cannot move to another administrator workspace.');
      }
      activities.set(activity.id, cloneActivity(activity));
      for (const [id, record] of records) {
        if (record.activityId === activity.id) records.delete(id);
      }
      const snapshots = participants.map((participant) => attendanceRecord(activity, participant));
      snapshots.forEach((record) => records.set(record.id, cloneRecord(record)));
      return { activity: cloneActivity(activity), records: snapshots.map(cloneRecord) };
    },

    async listActivities(scope) {
      return [...activities.values()]
        .filter((activity) => activity.organizationId === scope.organizationId && activity.managerId === scope.managerId)
        .map(cloneActivity);
    },

    async findActivity(input) {
      const activity = activities.get(input.activityId);
      return activity && activity.organizationId === input.organizationId && activity.managerId === input.managerId
        ? cloneActivity(activity)
        : undefined;
    },

    async deleteActivity(input) {
      const activity = activities.get(input.activityId);
      if (!activity || activity.organizationId !== input.organizationId || activity.managerId !== input.managerId) return false;
      activities.delete(input.activityId);
      for (const [id, record] of records) {
        if (record.organizationId === input.organizationId && record.managerId === input.managerId && record.activityId === input.activityId) records.delete(id);
      }
      return true;
    },

    async listAttendanceRecords(input) {
      return [...records.values()]
        .filter((record) => record.organizationId === input.organizationId && record.managerId === input.managerId && record.activityId === input.activityId)
        .map(cloneRecord);
    },
  };
}
