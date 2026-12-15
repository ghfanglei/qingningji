import type { PermissionScopeType } from '../domain/types';
import { PERMISSION_CODES, type PermissionCode } from './codes';

export type RolePresetKey =
  | 'class_attendance_officer'
  | 'class_study_rep'
  | 'course_ta'
  | 'club_manager'
  | 'academic_admin';

export interface RolePresetDefinition {
  key: RolePresetKey;
  label: string;
  description: string;
  scopeTypes: readonly PermissionScopeType[];
  permissions: readonly PermissionCode[];
}

export const ROLE_PRESETS: Record<RolePresetKey, RolePresetDefinition> = {
  class_attendance_officer: {
    key: 'class_attendance_officer',
    label: '班级考勤员',
    description: '负责班级/组织的考勤发起、请假审批、考勤更正与考勤统计查看',
    scopeTypes: ['organization'],
    permissions: [
      PERMISSION_CODES.ORG_READ,
      PERMISSION_CODES.CHECKIN_SESSION_CREATE,
      PERMISSION_CODES.CHECKIN_SESSION_READ,
      PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
      PERMISSION_CODES.CHECKIN_RECORD_CORRECT,
      PERMISSION_CODES.STATS_READ,
    ],
  },
  class_study_rep: {
    key: 'class_study_rep',
    label: '学习委员 / 课代表',
    description: '协助发布实训与作业、批改评分、退回修改及查看学习统计',
    scopeTypes: ['organization', 'course'],
    permissions: [
      PERMISSION_CODES.ORG_READ,
      PERMISSION_CODES.COURSE_READ,
      PERMISSION_CODES.TASK_CREATE,
      PERMISSION_CODES.TASK_READ,
      PERMISSION_CODES.TASK_GRADE,
      PERMISSION_CODES.TASK_RETURN,
      PERMISSION_CODES.STATS_READ,
    ],
  },
  course_ta: {
    key: 'course_ta',
    label: '课程助教',
    description: '协助授课教师管理课程考勤、请假审批与作业批改（不含教师 AI 助教工作台）',
    scopeTypes: ['course'],
    permissions: [
      PERMISSION_CODES.COURSE_READ,
      PERMISSION_CODES.CHECKIN_SESSION_CREATE,
      PERMISSION_CODES.CHECKIN_SESSION_READ,
      PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
      PERMISSION_CODES.CHECKIN_RECORD_CORRECT,
      PERMISSION_CODES.TASK_CREATE,
      PERMISSION_CODES.TASK_READ,
      PERMISSION_CODES.TASK_GRADE,
      PERMISSION_CODES.TASK_RETURN,
      PERMISSION_CODES.STATS_READ,
      PERMISSION_CODES.STATS_EXPORT,
    ],
  },
  club_manager: {
    key: 'club_manager',
    label: '社团管理员',
    description: '负责社团信息维护、成员管理、活动考勤与任务发布',
    scopeTypes: ['organization'],
    permissions: [
      PERMISSION_CODES.ORG_READ,
      PERMISSION_CODES.ORG_UPDATE,
      PERMISSION_CODES.ORG_MEMBER_MANAGE,
      PERMISSION_CODES.CHECKIN_SESSION_CREATE,
      PERMISSION_CODES.CHECKIN_SESSION_READ,
      PERMISSION_CODES.TASK_CREATE,
      PERMISSION_CODES.TASK_READ,
      PERMISSION_CODES.STATS_READ,
    ],
  },
  academic_admin: {
    key: 'academic_admin',
    label: '教务管理员',
    description: '平台级教务管理，涵盖组织审核、设备审核、解绑及全平台组织课程管理',
    scopeTypes: ['platform'],
    permissions: [
      PERMISSION_CODES.PLATFORM_ORG_REQUEST_REVIEW,
      PERMISSION_CODES.PLATFORM_DEVICE_REVIEW,
      PERMISSION_CODES.PLATFORM_USER_UNBIND,
      PERMISSION_CODES.ORG_CREATE,
      PERMISSION_CODES.ORG_READ,
      PERMISSION_CODES.ORG_UPDATE,
      PERMISSION_CODES.ORG_MEMBER_MANAGE,
      PERMISSION_CODES.ORG_PERMISSION_GRANT,
      PERMISSION_CODES.COURSE_CREATE,
      PERMISSION_CODES.COURSE_READ,
      PERMISSION_CODES.COURSE_UPDATE,
      PERMISSION_CODES.COURSE_ARCHIVE,
      PERMISSION_CODES.COURSE_PERMISSION_GRANT,
      PERMISSION_CODES.STATS_READ,
      PERMISSION_CODES.STATS_EXPORT,
    ],
  },
};

export function expandRolePresetPermissions(presetKey: RolePresetKey): PermissionCode[] {
  const preset = ROLE_PRESETS[presetKey];
  if (!preset) {
    throw new Error(`Unknown role preset: ${String(presetKey)}`);
  }
  return [...preset.permissions];
}
