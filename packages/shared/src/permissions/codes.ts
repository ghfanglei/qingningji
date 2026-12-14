export const PERMISSION_CODES = {
  // 1. platform:* 平台级权限
  PLATFORM_ORG_REQUEST_REVIEW: 'platform:org_request:review',
  PLATFORM_DEVICE_REVIEW: 'platform:device:review',
  PLATFORM_USER_UNBIND: 'platform:user:unbind',
  PLATFORM_ADMIN_MANAGE: 'platform:admin:manage',

  // 2. org:* 组织级权限
  ORG_CREATE: 'org:create',
  ORG_READ: 'org:read',
  ORG_UPDATE: 'org:update',
  ORG_MEMBER_MANAGE: 'org:member:manage',
  ORG_PERMISSION_GRANT: 'org:permission:grant',

  // 3. course:* 课程级权限
  COURSE_CREATE: 'course:create',
  COURSE_READ: 'course:read',
  COURSE_UPDATE: 'course:update',
  COURSE_ARCHIVE: 'course:archive',
  COURSE_PERMISSION_GRANT: 'course:permission:grant',

  // 4. checkin:* 考勤级权限
  CHECKIN_DEVICE_MANAGE: 'checkin:device:manage',
  CHECKIN_SESSION_CREATE: 'checkin:session:create',
  CHECKIN_SESSION_READ: 'checkin:session:read',
  CHECKIN_LEAVE_REVIEW: 'checkin:leave:review',
  CHECKIN_RECORD_CORRECT: 'checkin:record:correct',

  // 5. task:* 实训与作业权限
  TASK_CREATE: 'task:create',
  TASK_READ: 'task:read',
  TASK_GRADE: 'task:grade',
  TASK_RETURN: 'task:return',

  // 6. stats:* 统计与导出权限
  STATS_READ: 'stats:read',
  STATS_EXPORT: 'stats:export',

  // 7. review:* 审核与 AI 初评权限
  REVIEW_PROFILE_APPROVE: 'review:profile:approve',
  REVIEW_AI_INVOKE: 'review:ai:invoke',
  REVIEW_AI_CONFIRM: 'review:ai:confirm',
} as const;

export type PermissionCode = (typeof PERMISSION_CODES)[keyof typeof PERMISSION_CODES];

export const ALL_PERMISSION_CODES: readonly PermissionCode[] = Object.values(PERMISSION_CODES);

export const READ_ONLY_PERMISSIONS: ReadonlySet<string> = new Set([
  PERMISSION_CODES.ORG_READ,
  PERMISSION_CODES.COURSE_READ,
  PERMISSION_CODES.CHECKIN_SESSION_READ,
  PERMISSION_CODES.TASK_READ,
  PERMISSION_CODES.STATS_READ,
]);

export const SELF_REVIEW_FORBIDDEN_PERMISSIONS: ReadonlySet<string> = new Set([
  PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
  PERMISSION_CODES.CHECKIN_RECORD_CORRECT,
  PERMISSION_CODES.TASK_GRADE,
  PERMISSION_CODES.TASK_RETURN,
  PERMISSION_CODES.REVIEW_PROFILE_APPROVE,
  PERMISSION_CODES.REVIEW_AI_CONFIRM,
]);
