export const PERMISSION_CODE = {
  ACTIVITY_MANAGE: 'activity.manage',
  ATTENDANCE_MANAGE: 'attendance.manage',
  INTERACTION_ASSIST: 'interaction.assist',
  INTERACTION_MANAGE: 'interaction.manage',
  MEMBER_MANAGE: 'member.manage',
  TASK_MANAGE: 'task.manage',
  VENUE_MANAGE: 'venue.manage',
  EXPORT_MANAGE: 'export.manage',
} as const;

export type PermissionCode =
  (typeof PERMISSION_CODE)[keyof typeof PERMISSION_CODE];

const permissionCodes = new Set<string>(Object.values(PERMISSION_CODE));

export function isPermissionCode(value: unknown): value is PermissionCode {
  return typeof value === 'string' && permissionCodes.has(value);
}
