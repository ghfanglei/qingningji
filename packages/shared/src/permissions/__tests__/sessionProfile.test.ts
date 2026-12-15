import { describe, expect, it } from 'vitest';
import {
  computeSessionProfile,
  expandRolePresetPermissions,
  PERMISSION_CODES,
  ROLE_PRESETS,
  type PermissionGrant,
  type User,
} from '../../index';

const baseUser: Omit<User, 'id' | 'baseRole'> = {
  name: '测试用户',
  status: 'active',
  createdAt: 1000,
  updatedAt: 1000,
};

describe('ROLE_PRESETS & computeSessionProfile', () => {
  it('ROLE_PRESETS 展开为原子权限，且 course_ta 不包含 AI 助教工作台权限', () => {
    const officerPerms = expandRolePresetPermissions('class_attendance_officer');
    expect(officerPerms).toContain(PERMISSION_CODES.CHECKIN_SESSION_CREATE);
    expect(officerPerms).toContain(PERMISSION_CODES.CHECKIN_LEAVE_REVIEW);

    const studyRepPerms = expandRolePresetPermissions('class_study_rep');
    expect(studyRepPerms).toContain(PERMISSION_CODES.TASK_GRADE);

    const taPerms = expandRolePresetPermissions('course_ta');
    expect(taPerms).toContain(PERMISSION_CODES.TASK_GRADE);
    expect(taPerms).not.toContain(PERMISSION_CODES.REVIEW_AI_INVOKE);
    expect(taPerms).not.toContain(PERMISSION_CODES.REVIEW_AI_CONFIRM);

    expect(ROLE_PRESETS.club_manager.scopeTypes).toEqual(['organization']);
    expect(ROLE_PRESETS.academic_admin.scopeTypes).toEqual(['platform']);
  });

  it('system_admin 计算结果包含管理菜单且不包含 teacher 专属 agent:workbench', () => {
    const admin: User = {
      ...baseUser,
      id: 'usr_admin',
      accountNo: 'admin',
      passwordHash: 'secret_hash',
      passwordSalt: 'secret_salt',
      baseRole: 'system_admin',
    };

    const profile = computeSessionProfile(admin, []);
    expect('passwordHash' in profile.user).toBe(false);
    expect('passwordSalt' in profile.user).toBe(false);
    expect(profile.capabilities).toContain('platform:admin');
    expect(profile.capabilities).not.toContain('agent:workbench');
    expect(profile.navMenus).toContain('admin-overview');
    expect(profile.navMenus).toContain('audit');
    expect(profile.navMenus).not.toContain('workbench');
  });

  it('teacher 计算结果包含 agent:workbench 与教师工作台菜单', () => {
    const teacher: User = {
      ...baseUser,
      id: 'usr_teacher',
      accountNo: 'T001',
      baseRole: 'teacher',
    };

    const profile = computeSessionProfile(teacher, []);
    expect(profile.capabilities).toContain('agent:workbench');
    expect(profile.navMenus[0]).toBe('workbench');
  });

  it('普通学生仅具备 student:workspace 与 student-home，不显示考勤管理入口', () => {
    const student: User = {
      ...baseUser,
      id: 'usr_stu1',
      accountNo: '20260001',
      studentNo: '20260001',
      baseRole: 'student',
    };

    const profile = computeSessionProfile(student, []);
    expect(profile.capabilities).toEqual(['student:workspace']);
    expect(profile.navMenus).toEqual(['student-home']);
    expect(profile.scopedGrants).toHaveLength(0);
  });

  it('拥有班级考勤员授权的学生自动获得 checkin:manage 与 checkin 菜单，过期/已回收授权不生效', () => {
    const student: User = {
      ...baseUser,
      id: 'usr_stu2',
      accountNo: '20260002',
      studentNo: '20260002',
      baseRole: 'student',
    };

    const now = 10_000;
    const grants: PermissionGrant[] = [
      {
        id: 'grant_active',
        userId: 'usr_stu2',
        scopeType: 'organization',
        scopeId: 'org_1',
        presetKey: 'class_attendance_officer',
        permissions: expandRolePresetPermissions('class_attendance_officer'),
        grantedBy: 'usr_teacher',
        expiresAt: 20_000,
        revokedAt: null,
        createdAt: 1000,
        updatedAt: 1000,
      },
      {
        id: 'grant_expired',
        userId: 'usr_stu2',
        scopeType: 'course',
        scopeId: 'course_1',
        permissions: [PERMISSION_CODES.TASK_GRADE],
        grantedBy: 'usr_teacher',
        expiresAt: 5_000,
        revokedAt: null,
        createdAt: 1000,
        updatedAt: 1000,
      },
    ];

    const profile = computeSessionProfile(student, grants, {
      now,
      scopeNames: { 'organization:org_1': '计科2601班' },
    });

    expect(profile.scopedGrants).toHaveLength(1);
    expect(profile.scopedGrants[0].scopeName).toBe('计科2601班');
    expect(profile.capabilities).toContain('checkin:manage');
    expect(profile.capabilities).not.toContain('task:manage');
    expect(profile.capabilities).not.toContain('agent:workbench');
    expect(profile.navMenus).toEqual(['student-home', 'checkin']);
  });
});
