import { writeAuditLog, type CourseStatus, type OrgCreationRequestStatus } from '@qingning/shared';
import {
  archiveCourse,
  bindCourseOrg,
  createCourse,
  listCourses,
  unbindCourseOrg,
  updateCourse,
} from './course-service';
import type { CoreDatabase } from './db';
import { initV2Collections } from './init-collections';
import { createMiniProgramCode } from './mini-program-code';
import {
  createOrganization,
  listOrgCreationRequests,
  listOrganizations,
  reviewOrgCreationRequest,
  submitOrgCreationRequest,
  updateOrganization,
} from './org-service';
import { assertWebAdminAccess } from './permission-context';
import {
  grantMemberPermissions,
  listScopeMembersWithGrants,
  revokePermissionGrant,
} from './permission-service';
import {
  claimStudentIdentity,
  commitRosterImport,
  getMyOrganizationsAndCourses,
  listRosterStudents,
  previewRosterImport,
  unbindStudentIdentity,
  type RosterImportRowInput,
} from './roster-service';
import { silentLogin, type SilentLoginContext } from './silent-login';
import { getStudentDailyTodos } from './todo-service';
import { createWebLoginService } from './web-login';

export * from './course-service';
export * from './db';
export * from './init-collections';
export * from './mini-program-code';
export * from './org-service';
export * from './permission-context';
export * from './permission-service';
export * from './roster-service';
export * from './silent-login';
export * from './todo-service';
export * from './web-login';

export interface SvcCoreEvent {
  action?: string;
  payload?: Record<string, unknown>;
  wxContext?: SilentLoginContext;
  userId?: string;
}

export function createSvcCoreHandler(db: CoreDatabase) {
  const appId = process.env.WECHAT_MINIPROGRAM_APP_ID ?? '';
  const appSecret = process.env.WECHAT_MINIPROGRAM_APP_SECRET ?? '';
  const qrGenerator =
    appId && appSecret ? createMiniProgramCode({ appId, appSecret }) : undefined;

  const webLogin = createWebLoginService({
    database: db,
    createQrCode: qrGenerator ? (scene) => qrGenerator(scene) : undefined,
    authorizeUser: (userId) => assertWebAdminAccess(db, userId).then(() => undefined),
  });

  return async (event: SvcCoreEvent = {}) => {
    const payload = event.payload ?? {};

    switch (event.action) {
      case 'auth.silentLogin': {
        const result = await silentLogin(db, event.wxContext ?? {});
        return { ok: true, data: result };
      }
      case 'auth.web.start': {
        const result = await webLogin.start();
        return { ok: true, data: result };
      }
      case 'auth.web.confirm': {
        const result = await webLogin.confirm({
          challengeId: String(payload.challengeId ?? ''),
          userId: String(event.userId ?? payload.userId ?? ''),
        });
        await writeAuditLog(db, {
          actorId: String(event.userId ?? payload.userId ?? 'unknown'),
          action: 'auth.web.confirm',
          scopeType: 'platform',
          scopeId: 'platform',
          targetId: String(payload.challengeId ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'auth.web.poll': {
        const result = await webLogin.poll({
          challengeId: String(payload.challengeId ?? ''),
          verifier: String(payload.verifier ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'auth.web.authenticate': {
        const result = await webLogin.authenticate(String(payload.sessionToken ?? ''));
        return { ok: true, data: result };
      }
      case 'auth.web.logout': {
        await webLogin.logout(String(payload.sessionToken ?? ''));
        return { ok: true };
      }
      case 'core.org.create': {
        const actorId = String(event.userId ?? '');
        const org = await createOrganization(db, actorId, {
          name: String(payload.name ?? ''),
          category: String(payload.category ?? ''),
          description: payload.description ? String(payload.description) : undefined,
          qqGroupId: payload.qqGroupId ? String(payload.qqGroupId) : undefined,
        });
        return { ok: true, data: org };
      }
      case 'core.org.update': {
        const actorId = String(event.userId ?? '');
        const org = await updateOrganization(db, actorId, {
          orgId: String(payload.orgId ?? ''),
          name: payload.name !== undefined ? String(payload.name) : undefined,
          category: payload.category !== undefined ? String(payload.category) : undefined,
          description: payload.description !== undefined ? String(payload.description) : undefined,
          qqGroupId: payload.qqGroupId !== undefined ? String(payload.qqGroupId) : undefined,
          status:
            payload.status === 'active' || payload.status === 'archived'
              ? payload.status
              : undefined,
        });
        return { ok: true, data: org };
      }
      case 'core.org.list': {
        const actorId = String(event.userId ?? '');
        const orgs = await listOrganizations(db, actorId, {
          status:
            payload.status === 'active' || payload.status === 'archived'
              ? payload.status
              : undefined,
          category: payload.category ? String(payload.category) : undefined,
        });
        return { ok: true, data: orgs };
      }
      case 'core.orgRequest.submit': {
        const actorId = String(event.userId ?? '');
        const req = await submitOrgCreationRequest(db, actorId, {
          orgName: String(payload.orgName ?? ''),
          category: String(payload.category ?? ''),
          reason: String(payload.reason ?? ''),
        });
        return { ok: true, data: req };
      }
      case 'core.orgRequest.list': {
        const actorId = String(event.userId ?? '');
        const requests = await listOrgCreationRequests(db, actorId, {
          status: payload.status as OrgCreationRequestStatus | undefined,
        });
        return { ok: true, data: requests };
      }
      case 'core.orgRequest.review': {
        const actorId = String(event.userId ?? '');
        const decision = payload.decision === 'rejected' ? 'rejected' : 'approved';
        const result = await reviewOrgCreationRequest(db, actorId, {
          requestId: String(payload.requestId ?? ''),
          decision,
          reviewRemark: payload.reviewRemark ? String(payload.reviewRemark) : undefined,
        });
        return { ok: true, data: result };
      }
      case 'core.course.create': {
        const actorId = String(event.userId ?? '');
        const course = await createCourse(db, actorId, {
          name: String(payload.name ?? ''),
          semester: String(payload.semester ?? ''),
          description: payload.description ? String(payload.description) : undefined,
          reviewEnabled: Boolean(payload.reviewEnabled),
          orgIds: Array.isArray(payload.orgIds) ? payload.orgIds.map(String) : undefined,
        });
        return { ok: true, data: course };
      }
      case 'core.course.update': {
        const actorId = String(event.userId ?? '');
        const course = await updateCourse(db, actorId, {
          courseId: String(payload.courseId ?? ''),
          name: payload.name !== undefined ? String(payload.name) : undefined,
          semester: payload.semester !== undefined ? String(payload.semester) : undefined,
          description: payload.description !== undefined ? String(payload.description) : undefined,
          reviewEnabled:
            payload.reviewEnabled !== undefined ? Boolean(payload.reviewEnabled) : undefined,
        });
        return { ok: true, data: course };
      }
      case 'core.course.archive': {
        const actorId = String(event.userId ?? '');
        const course = await archiveCourse(db, actorId, {
          courseId: String(payload.courseId ?? ''),
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: course };
      }
      case 'core.course.list': {
        const actorId = String(event.userId ?? '');
        const courses = await listCourses(db, actorId, {
          semester: payload.semester ? String(payload.semester) : undefined,
          status: payload.status as CourseStatus | undefined,
          teacherId: payload.teacherId ? String(payload.teacherId) : undefined,
        });
        return { ok: true, data: courses };
      }
      case 'core.course.bindOrg': {
        const actorId = String(event.userId ?? '');
        const binding = await bindCourseOrg(db, actorId, {
          courseId: String(payload.courseId ?? ''),
          orgId: String(payload.orgId ?? ''),
        });
        return { ok: true, data: binding };
      }
      case 'core.course.unbindOrg': {
        const actorId = String(event.userId ?? '');
        const result = await unbindCourseOrg(db, actorId, {
          courseId: String(payload.courseId ?? ''),
          orgId: String(payload.orgId ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'core.roster.preview': {
        const actorId = String(event.userId ?? '');
        const rows = Array.isArray(payload.rows) ? (payload.rows as RosterImportRowInput[]) : [];
        const preview = await previewRosterImport(db, actorId, rows);
        return { ok: true, data: preview };
      }
      case 'core.roster.commit': {
        const actorId = String(event.userId ?? '');
        const rows = Array.isArray(payload.rows) ? (payload.rows as RosterImportRowInput[]) : [];
        const result = await commitRosterImport(db, actorId, rows);
        return { ok: true, data: result };
      }
      case 'core.roster.students': {
        const actorId = String(event.userId ?? '');
        const students = await listRosterStudents(db, actorId);
        return { ok: true, data: students };
      }
      case 'core.user.claim': {
        const actorId = String(event.userId ?? '');
        const result = await claimStudentIdentity(db, actorId, {
          studentNo: String(payload.studentNo ?? ''),
          name: String(payload.name ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'core.user.unbind': {
        const actorId = String(event.userId ?? '');
        const result = await unbindStudentIdentity(db, actorId, {
          userId: String(payload.userId ?? ''),
          reason: String(payload.reason ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'core.user.myScope': {
        const actorId = String(event.userId ?? '');
        const result = await getMyOrganizationsAndCourses(db, actorId);
        return { ok: true, data: result };
      }
      case 'core.permission.grant': {
        const actorId = String(event.userId ?? '');
        const grant = await grantMemberPermissions(db, actorId, {
          userId: String(payload.userId ?? ''),
          scopeType: payload.scopeType === 'course' ? 'course' : 'organization',
          scopeId: String(payload.scopeId ?? ''),
          permissions: Array.isArray(payload.permissions) ? payload.permissions.map(String) : [],
          expiresAt:
            payload.expiresAt === null || payload.expiresAt === undefined
              ? null
              : Number(payload.expiresAt),
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: grant };
      }
      case 'core.permission.revoke': {
        const actorId = String(event.userId ?? '');
        const grant = await revokePermissionGrant(db, actorId, {
          grantId: String(payload.grantId ?? ''),
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: grant };
      }
      case 'core.permission.members': {
        const actorId = String(event.userId ?? '');
        const members = await listScopeMembersWithGrants(db, actorId, {
          scopeType: payload.scopeType === 'course' ? 'course' : 'organization',
          scopeId: String(payload.scopeId ?? ''),
        });
        return { ok: true, data: members };
      }
      case 'core.todo.daily': {
        const actorId = String(event.userId ?? '');
        const todos = await getStudentDailyTodos(db, actorId);
        return { ok: true, data: todos };
      }
      case 'initCollections': {
        const dbWithCreate = db as CoreDatabase & {
          createCollection?: (name: string) => Promise<unknown>;
        };
        if (typeof dbWithCreate.createCollection !== 'function') {
          throw new Error('Current database instance does not support createCollection');
        }
        const summary = await initV2Collections((name) => dbWithCreate.createCollection!(name));
        return { ok: summary.failed.length === 0, data: summary };
      }
      default:
        return {
          ok: true,
          service: 'svc-core',
          timestamp: Date.now(),
        };
    }
  };
}

export async function main(event: SvcCoreEvent = {}) {
  if (!event.action) {
    return {
      ok: true,
      service: 'svc-core',
      timestamp: Date.now(),
    };
  }
  // 运行时通过 tcb-admin-node / wx-server-sdk 注入数据库实例
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cloud = require('wx-server-sdk');
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const db = cloud.database() as CoreDatabase;
  const rawWxContext = cloud.getWXContext();
  const wxContext = event.wxContext ?? {
    unionId: rawWxContext.FROM_UNIONID || rawWxContext.UNIONID,
    miniProgramOpenId: rawWxContext.FROM_OPENID || rawWxContext.OPENID,
  };
  return createSvcCoreHandler(db)({ ...event, wxContext });
}
