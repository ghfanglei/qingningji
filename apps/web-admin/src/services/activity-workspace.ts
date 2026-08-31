import { apiCommand } from './api.ts';

type Command = (command: string, input: Record<string, unknown>) => Promise<unknown>;
type ActivityInput = Record<string, unknown>;

const CREATE_FIELDS = [
  'id', 'name', 'startAt', 'endAt', 'location', 'groupName', 'deviceId', 'participants',
] as const;
const UPDATE_FIELDS = [
  'name', 'startAt', 'endAt', 'location', 'groupName', 'deviceId', 'participants',
] as const;

function select(input: ActivityInput, fields: readonly string[]) {
  return Object.fromEntries(fields.filter((field) => field in input).map((field) => [field, input[field]]));
}

export function createActivityWorkspaceGateway(command: Command = apiCommand) {
  return {
    create(input: ActivityInput) {
      return command('activity.create', select(input, CREATE_FIELDS));
    },
    update(activityId: string, changes: ActivityInput) {
      return command('activity.update', { activityId, ...select(changes, UPDATE_FIELDS) });
    },
    delete(activityId: string) {
      return command('activity.delete', { activityId });
    },
    list() {
      return command('activity.list', {});
    },
    listAttendance(activityId: string) {
      return command('activity.attendance', { activityId });
    },
  };
}
