import { describe, expect, it } from 'vitest';
import type { PermissionGrant, User } from '../../domain/types';
import { PERMISSION_CODES } from '../codes';
import {
  PermissionDeniedError,
  assertGrantSubset,
  requirePermission,
} from '../guard';

const NOW = 1_700_000_000_000;

function makeUser(overrides: Partial<User> = {}): User {
  return {
    id: 'user-1',
    unionId: 'union-1',
    name: '测试用户',
    baseRole: 'student',
    status: 'active',
    createdAt: NOW - 10_000,
    updatedAt: NOW - 10_000,
    ...overrides,
  };
}

function makeGrant(overrides: Partial<PermissionGrant> = {}): PermissionGrant {
  return {
    id: 'grant-1',
    userId: 'user-1',
    scopeType: 'organization',
    scopeId: 'org-1',
    permissions: [PERMISSION_CODES.CHECKIN_LEAVE_REVIEW],
    grantedBy: 'teacher-1',
    expiresAt: NOW + 60_000,
    revokedAt: null,
    createdAt: NOW - 5_000,
    updatedAt: NOW - 5_000,
    ...overrides,
  };
}

describe('5-step permission guard engine', () => {
  describe('Step 1: 会话用户存在且状态正常', () => {
    it('未登录或用户不存在时返回 401', () => {
      expect(() =>
        requirePermission(
          { userId: 'user-1', user: null, now: NOW },
          {
            permission: PERMISSION_CODES.ORG_READ,
            scopeType: 'organization',
            scopeId: 'org-1',
          }
        )
      ).toThrowError(PermissionDeniedError);

      try {
        requirePermission(
          { userId: 'user-1', user: null, now: NOW },
          {
            permission: PERMISSION_CODES.ORG_READ,
            scopeType: 'organization',
            scopeId: 'org-1',
          }
        );
      } catch (err) {
        expect((err as PermissionDeniedError).statusCode).toBe(401);
      }
    });

    it('用户状态为 disabled 时返回 403', () => {
      const disabledUser = makeUser({ baseRole: 'system_admin', status: 'disabled' });
      expect(() =>
        requirePermission(
          { userId: disabledUser.id, user: disabledUser, now: NOW },
          {
            permission: PERMISSION_CODES.ORG_READ,
            scopeType: 'organization',
            scopeId: 'org-1',
          }
        )
      ).toThrowError(PermissionDeniedError);

      try {
        requirePermission(
          { userId: disabledUser.id, user: disabledUser, now: NOW },
          {
            permission: PERMISSION_CODES.ORG_READ,
            scopeType: 'organization',
            scopeId: 'org-1',
          }
        );
      } catch (err) {
        expect((err as PermissionDeniedError).statusCode).toBe(403);
        expect((err as PermissionDeniedError).code).toBe('USER_DISABLED');
      }
    });
  });

  describe('Step 2: 归档课程拦截写操作', () => {
    it('已归档课程拦截写操作（即使 system_admin 或授课教师也返回 403）', () => {
      const admin = makeUser({ id: 'admin-1', baseRole: 'system_admin' });
      expect(() =>
        requirePermission(
          { userId: admin.id, user: admin, courseStatus: 'archived', now: NOW },
          {
            permission: PERMISSION_CODES.TASK_CREATE,
            scopeType: 'course',
            scopeId: 'course-1',
          }
        )
      ).toThrowError(PermissionDeniedError);

      const teacher = makeUser({ id: 'teacher-1', baseRole: 'teacher' });
      try {
        requirePermission(
          {
            userId: teacher.id,
            user: teacher,
            ownedCourseIds: ['course-1'],
            courseStatus: 'archived',
            now: NOW,
          },
          {
            permission: PERMISSION_CODES.TASK_GRADE,
            scopeType: 'course',
            scopeId: 'course-1',
            targetUserId: 'student-2',
          }
        );
        expect.unreachable('should have thrown');
      } catch (err) {
        expect((err as PermissionDeniedError).statusCode).toBe(403);
        expect((err as PermissionDeniedError).code).toBe('COURSE_ARCHIVED');
      }
    });

    it('已归档课程允许只读操作', () => {
      const teacher = makeUser({ id: 'teacher-1', baseRole: 'teacher' });
      expect(() =>
        requirePermission(
          {
            userId: teacher.id,
            user: teacher,
            ownedCourseIds: ['course-1'],
            courseStatus: 'archived',
            now: NOW,
          },
          {
            permission: PERMISSION_CODES.COURSE_READ,
            scopeType: 'course',
            scopeId: 'course-1',
          }
        )
      ).not.toThrow();
    });
  });

  describe('Step 3: 角色直通、权限过期与跨组织隔离', () => {
    it('system_admin 直通非归档、非自审操作', () => {
      const admin = makeUser({ id: 'admin-1', baseRole: 'system_admin' });
      expect(() =>
        requirePermission(
          { userId: admin.id, user: admin, now: NOW },
          {
            permission: PERMISSION_CODES.PLATFORM_ORG_REQUEST_REVIEW,
            scopeType: 'platform',
            scopeId: 'platform',
          }
        )
      ).not.toThrow();
    });

    it('授课教师对其本人课程自动具备课程权限，对他人课程无权', () => {
      const teacher = makeUser({ id: 'teacher-1', baseRole: 'teacher' });
      expect(() =>
        requirePermission(
          {
            userId: teacher.id,
            user: teacher,
            ownedCourseIds: ['course-own'],
            courseStatus: 'active',
            now: NOW,
          },
          {
            permission: PERMISSION_CODES.TASK_CREATE,
            scopeType: 'course',
            scopeId: 'course-own',
          }
        )
      ).not.toThrow();

      expect(() =>
        requirePermission(
          {
            userId: teacher.id,
            user: teacher,
            ownedCourseIds: ['course-own'],
            courseStatus: 'active',
            now: NOW,
          },
          {
            permission: PERMISSION_CODES.TASK_CREATE,
            scopeType: 'course',
            scopeId: 'course-other',
          }
        )
      ).toThrowError(PermissionDeniedError);
    });

    it('权限过期后被拒绝（403）', () => {
      const cadre = makeUser({ id: 'cadre-1', baseRole: 'student' });
      const expiredGrant = makeGrant({
        userId: cadre.id,
        expiresAt: NOW - 1,
      });

      expect(() =>
        requirePermission(
          { userId: cadre.id, user: cadre, grants: [expiredGrant], now: NOW },
          {
            permission: PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
            scopeType: 'organization',
            scopeId: 'org-1',
            targetUserId: 'student-2',
          }
        )
      ).toThrowError(PermissionDeniedError);
    });

    it('已撤销的权限被拒绝（403）', () => {
      const cadre = makeUser({ id: 'cadre-1', baseRole: 'student' });
      const revokedGrant = makeGrant({
        userId: cadre.id,
        revokedAt: NOW - 100,
      });

      expect(() =>
        requirePermission(
          { userId: cadre.id, user: cadre, grants: [revokedGrant], now: NOW },
          {
            permission: PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
            scopeType: 'organization',
            scopeId: 'org-1',
            targetUserId: 'student-2',
          }
        )
      ).toThrowError(PermissionDeniedError);
    });

    it('跨组织越权被拒绝（拥有 org-1 权限不能操作 org-2）', () => {
      const cadre = makeUser({ id: 'cadre-1', baseRole: 'student' });
      const org1Grant = makeGrant({
        userId: cadre.id,
        scopeType: 'organization',
        scopeId: 'org-1',
      });

      // 操作 org-1 允许
      expect(() =>
        requirePermission(
          { userId: cadre.id, user: cadre, grants: [org1Grant], now: NOW },
          {
            permission: PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
            scopeType: 'organization',
            scopeId: 'org-1',
            targetUserId: 'student-2',
          }
        )
      ).not.toThrow();

      // 跨组织操作 org-2 拒绝
      expect(() =>
        requirePermission(
          { userId: cadre.id, user: cadre, grants: [org1Grant], now: NOW },
          {
            permission: PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
            scopeType: 'organization',
            scopeId: 'org-2',
            targetUserId: 'student-2',
          }
        )
      ).toThrowError(PermissionDeniedError);
    });
  });

  describe('Step 4: 强制防自审', () => {
    it('班干部审批自己请假或给自己更正考勤一律返回 403', () => {
      const cadre = makeUser({ id: 'cadre-1', baseRole: 'student' });
      const grant = makeGrant({
        userId: cadre.id,
        scopeType: 'organization',
        scopeId: 'org-1',
        permissions: [
          PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
          PERMISSION_CODES.CHECKIN_RECORD_CORRECT,
          PERMISSION_CODES.TASK_GRADE,
          PERMISSION_CODES.REVIEW_PROFILE_APPROVE,
        ],
      });

      const selfActions = [
        PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
        PERMISSION_CODES.CHECKIN_RECORD_CORRECT,
        PERMISSION_CODES.TASK_GRADE,
        PERMISSION_CODES.REVIEW_PROFILE_APPROVE,
      ];

      for (const permission of selfActions) {
        try {
          requirePermission(
            { userId: cadre.id, user: cadre, grants: [grant], now: NOW },
            {
              permission,
              scopeType: 'organization',
              scopeId: 'org-1',
              targetUserId: cadre.id,
            }
          );
          expect.unreachable(`Expected self-review rejection for ${permission}`);
        } catch (err) {
          expect((err as PermissionDeniedError).statusCode).toBe(403);
          expect((err as PermissionDeniedError).code).toBe('SELF_REVIEW_FORBIDDEN');
        }
      }
    });

    it('即使 system_admin 也禁止对自己执行防自审动作', () => {
      const admin = makeUser({ id: 'admin-1', baseRole: 'system_admin' });
      expect(() =>
        requirePermission(
          { userId: admin.id, user: admin, now: NOW },
          {
            permission: PERMISSION_CODES.REVIEW_PROFILE_APPROVE,
            scopeType: 'platform',
            scopeId: 'platform',
            targetUserId: admin.id,
          }
        )
      ).toThrowError(PermissionDeniedError);
    });
  });

  describe('Step 5: 防越权转授校验 assertGrantSubset', () => {
    it('授出权限为授权人自身权限子集时通过', () => {
      expect(() =>
        assertGrantSubset(
          [
            PERMISSION_CODES.CHECKIN_SESSION_CREATE,
            PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
            PERMISSION_CODES.TASK_READ,
          ],
          [PERMISSION_CODES.CHECKIN_LEAVE_REVIEW, PERMISSION_CODES.TASK_READ]
        )
      ).not.toThrow();
    });

    it('授出权限超出自身权限时被拒绝（403）', () => {
      try {
        assertGrantSubset(
          [PERMISSION_CODES.CHECKIN_SESSION_READ],
          [PERMISSION_CODES.CHECKIN_SESSION_READ, PERMISSION_CODES.PLATFORM_ADMIN_MANAGE]
        );
        expect.unreachable('should have thrown');
      } catch (err) {
        expect(err).toBeInstanceOf(PermissionDeniedError);
        expect((err as PermissionDeniedError).statusCode).toBe(403);
        expect((err as PermissionDeniedError).code).toBe('GRANT_ESCALATION_FORBIDDEN');
      }
    });
  });
});
