import {
  PermissionDeniedError,
  resolveRequestActor,
  writeAuditLog,
  type BaseRole,
  type CourseStatus,
  type InternalAuthToken,
  type OrgCreationRequestStatus,
  type PermissionScopeType,
  type ServerRuntimeContext,
  type UserStatus,
} from '@qingning/shared';
import {
  adminCreateUser,
  adminResetPassword,
  adminUpdateUserStatus,
  bindWechat,
  changePassword,
  getSessionProfile,
  listAdminUsers,
  listAuditLogs,
  loginByPassword,
  loginByWechat,
  unbindWechat,
  type WechatAuthContext,
} from './auth-service';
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
import { requireActiveUser } from './permission-context';
import {
  grantMemberPermissions,
  listScopeMembersWithGrants,
  revokePermissionGrant,
} from './permission-service';
import { verifySessionToken } from './session-token';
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

export * from './auth-service';
export * from './course-service';
export * from './db';
export * from './init-collections';
export * from './mini-program-code';
export * from './org-service';
export * from './password';
export * from './permission-context';
export * from './permission-service';
export * from './roster-service';
export * from './session-token';
export * from './silent-login';
export * from './todo-service';
export * from './web-login';

export interface SvcCoreEvent {
  action?: string;
  payload?: Record<string, unknown>;
  /** 仅作类型声明兼容，服务端严禁信任客户端传入的 wxContext */
  wxContext?: SilentLoginContext & WechatAuthContext;
  /** 仅作类型声明兼容，服务端严禁信任客户端传入的 userId */
  userId?: string;
  _internalAuth?: InternalAuthToken;
}

const SVC_CORE_PUBLIC_ACTIONS: ReadonlySet<string> = new Set([
  'auth.loginByWechat',
  'auth.bindWechat',
  'auth.loginByPassword',
  'auth.qrCreate',
  'auth.qrPoll',
  'auth.web.start',
  'auth.web.poll',
  'auth.silentLogin',
]);

export function createSvcCoreHandler(db: CoreDatabase) {
  const appId = process.env.WECHAT_MINIPROGRAM_APP_ID ?? '';
  const appSecret = process.env.WECHAT_MINIPROGRAM_APP_SECRET ?? '';
  const qrGenerator =
    appId && appSecret ? createMiniProgramCode({ appId, appSecret }) : undefined;

  const webLogin = createWebLoginService({
    database: db,
    createQrCode: qrGenerator ? (scene) => qrGenerator(scene) : undefined,
    authorizeUser: (userId) => requireActiveUser(db, userId).then(() => undefined),
  });

  return async (event: SvcCoreEvent = {}, runtimeContext: ServerRuntimeContext = {}) => {
    const action = typeof event.action === 'string' ? event.action.trim() : '';
    if (!action) {
      return {
        ok: true,
        service: 'svc-core',
        timestamp: Date.now(),
      };
    }

    const payload = event.payload ?? {};
    const { actorId, isInternal, wxContext } = await resolveRequestActor(db, {
      action,
      internalAuth: event._internalAuth,
      serverWxContext: runtimeContext.wxContext,
      publicActions: SVC_CORE_PUBLIC_ACTIONS,
      internalAuthSecret: runtimeContext.internalAuthSecret,
      now: runtimeContext.now ? runtimeContext.now() : undefined,
    });

    switch (action) {
      case 'auth.loginByPassword': {
        const result = await loginByPassword(db, {
          accountNo: String(payload.accountNo ?? ''),
          password: String(payload.password ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'auth.loginByWechat': {
        const result = await loginByWechat(db, wxContext);
        return { ok: true, data: result };
      }
      case 'auth.bindWechat': {
        const result = await bindWechat(
          db,
          {
            accountNo: String(payload.accountNo ?? ''),
            password: String(payload.password ?? ''),
          },
          wxContext
        );
        return { ok: true, data: result };
      }
      case 'auth.unbindWechat': {
        const result = await unbindWechat(db, actorId, {
          targetUserId: payload.targetUserId ? String(payload.targetUserId) : undefined,
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: result };
      }
      case 'auth.changePassword': {
        const result = await changePassword(db, actorId, {
          oldPassword: payload.oldPassword !== undefined ? String(payload.oldPassword) : undefined,
          newPassword: String(payload.newPassword ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'admin.resetPassword': {
        const result = await adminResetPassword(db, actorId, {
          targetUserId: String(payload.targetUserId ?? ''),
          newPassword: payload.newPassword !== undefined ? String(payload.newPassword) : undefined,
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: result };
      }
      case 'auth.getSessionProfile': {
        const profile = await getSessionProfile(db, actorId);
        return { ok: true, data: profile };
      }
      case 'admin.users.list': {
        const users = await listAdminUsers(db, actorId);
        return { ok: true, data: users };
      }
      case 'admin.users.create': {
        const user = await adminCreateUser(db, actorId, {
          accountNo: String(payload.accountNo ?? ''),
          name: String(payload.name ?? ''),
          baseRole: String(payload.baseRole ?? '') as BaseRole,
          initialPassword:
            payload.initialPassword !== undefined ? String(payload.initialPassword) : undefined,
        });
        return { ok: true, data: user };
      }
      case 'admin.users.updateStatus': {
        const user = await adminUpdateUserStatus(db, actorId, {
          targetUserId: String(payload.targetUserId ?? ''),
          status: String(payload.status ?? '') as UserStatus,
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: user };
      }
      case 'admin.auditLogs': {
        const logs = await listAuditLogs(
          db,
          actorId,
          payload.limit !== undefined ? Number(payload.limit) : 100
        );
        return { ok: true, data: logs };
      }
      case 'auth.silentLogin': {
        const result = await silentLogin(db, wxContext);
        return { ok: true, data: result };
      }
      case 'auth.qrCreate':
      case 'auth.web.start': {
        const result = await webLogin.start();
        return { ok: true, data: result };
      }
      case 'auth.qrConfirm':
      case 'auth.web.confirm': {
        const result = await webLogin.confirm({
          challengeId: String(payload.challengeId ?? ''),
          userId: actorId,
        });
        await writeAuditLog(db, {
          actorId: actorId || 'unknown',
          action: 'auth.web.confirm',
          scopeType: 'platform',
          scopeId: 'platform',
          targetId: String(payload.challengeId ?? ''),
        });
        const sessionProfile = await getSessionProfile(db, actorId);
        return { ok: true, data: { ...result, sessionProfile } };
      }
      case 'auth.qrPoll':
      case 'auth.web.poll': {
        const result = await webLogin.poll({
          challengeId: String(payload.challengeId ?? ''),
          verifier: String(payload.verifier ?? ''),
        });
        if (result.status === 'confirmed' && result.sessionToken) {
          const auth = await webLogin.authenticate(result.sessionToken);
          const sessionProfile = await getSessionProfile(db, auth.userId);
          return {
            ok: true,
            data: {
              ...result,
              token: result.sessionToken,
              sessionProfile,
            },
          };
        }
        return { ok: true, data: result };
      }
      case 'auth.web.authenticate': {
        const token = String(payload.sessionToken ?? '');
        if (token.startsWith('v2.')) {
          const verified = verifySessionToken(token);
          await requireActiveUser(db, verified.userId);
          return { ok: true, data: verified };
        }
        const result = await webLogin.authenticate(token);
        return { ok: true, data: result };
      }
      case 'auth.web.logout': {
        await webLogin.logout(String(payload.sessionToken ?? ''));
        return { ok: true };
      }
      case 'core.org.create': {
        const org = await createOrganization(db, actorId, {
          name: String(payload.name ?? ''),
          category: String(payload.category ?? ''),
          description: payload.description ? String(payload.description) : undefined,
          qqGroupId: payload.qqGroupId ? String(payload.qqGroupId) : undefined,
        });
        return { ok: true, data: org };
      }
      case 'core.org.update': {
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
        const req = await submitOrgCreationRequest(db, actorId, {
          orgName: String(payload.orgName ?? ''),
          category: String(payload.category ?? ''),
          reason: String(payload.reason ?? ''),
        });
        return { ok: true, data: req };
      }
      case 'core.orgRequest.list': {
        const requests = await listOrgCreationRequests(db, actorId, {
          status: payload.status as OrgCreationRequestStatus | undefined,
        });
        return { ok: true, data: requests };
      }
      case 'core.orgRequest.review': {
        const decision = payload.decision === 'rejected' ? 'rejected' : 'approved';
        const result = await reviewOrgCreationRequest(db, actorId, {
          requestId: String(payload.requestId ?? ''),
          decision,
          reviewRemark: payload.reviewRemark ? String(payload.reviewRemark) : undefined,
        });
        return { ok: true, data: result };
      }
      case 'core.course.create': {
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
        const course = await archiveCourse(db, actorId, {
          courseId: String(payload.courseId ?? ''),
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: course };
      }
      case 'core.course.list': {
        const courses = await listCourses(db, actorId, {
          semester: payload.semester ? String(payload.semester) : undefined,
          status: payload.status as CourseStatus | undefined,
          teacherId: payload.teacherId ? String(payload.teacherId) : undefined,
        });
        return { ok: true, data: courses };
      }
      case 'core.course.bindOrg': {
        const binding = await bindCourseOrg(db, actorId, {
          courseId: String(payload.courseId ?? ''),
          orgId: String(payload.orgId ?? ''),
        });
        return { ok: true, data: binding };
      }
      case 'core.course.unbindOrg': {
        const result = await unbindCourseOrg(db, actorId, {
          courseId: String(payload.courseId ?? ''),
          orgId: String(payload.orgId ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'core.roster.preview': {
        const rows = Array.isArray(payload.rows) ? (payload.rows as RosterImportRowInput[]) : [];
        const preview = await previewRosterImport(db, actorId, rows);
        return { ok: true, data: preview };
      }
      case 'core.roster.commit': {
        const rows = Array.isArray(payload.rows) ? (payload.rows as RosterImportRowInput[]) : [];
        const result = await commitRosterImport(db, actorId, rows);
        return { ok: true, data: result };
      }
      case 'core.roster.students': {
        const students = await listRosterStudents(db, actorId);
        return { ok: true, data: students };
      }
      case 'core.user.claim': {
        const result = await claimStudentIdentity(db, actorId, {
          studentNo: String(payload.studentNo ?? ''),
          name: String(payload.name ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'core.user.unbind': {
        const result = await unbindStudentIdentity(db, actorId, {
          userId: String(payload.userId ?? ''),
          reason: String(payload.reason ?? ''),
        });
        return { ok: true, data: result };
      }
      case 'core.user.myScope': {
        const result = await getMyOrganizationsAndCourses(db, actorId);
        return { ok: true, data: result };
      }
      case 'core.permission.grant': {
        const scopeType: PermissionScopeType =
          payload.scopeType === 'platform'
            ? 'platform'
            : payload.scopeType === 'course'
              ? 'course'
              : 'organization';
        const grant = await grantMemberPermissions(db, actorId, {
          userId: String(payload.userId ?? ''),
          scopeType,
          scopeId: String(payload.scopeId ?? ''),
          permissions: Array.isArray(payload.permissions) ? payload.permissions.map(String) : [],
          presetKey: payload.presetKey ? String(payload.presetKey) : undefined,
          expiresAt:
            payload.expiresAt === null || payload.expiresAt === undefined
              ? null
              : Number(payload.expiresAt),
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: grant };
      }
      case 'core.permission.revoke': {
        const grant = await revokePermissionGrant(db, actorId, {
          grantId: String(payload.grantId ?? ''),
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: grant };
      }
      case 'core.permission.members': {
        const scopeType: PermissionScopeType =
          payload.scopeType === 'platform'
            ? 'platform'
            : payload.scopeType === 'course'
              ? 'course'
              : 'organization';
        const members = await listScopeMembersWithGrants(db, actorId, {
          scopeType,
          scopeId: String(payload.scopeId ?? ''),
        });
        return { ok: true, data: members };
      }
      case 'core.todo.daily': {
        const todos = await getStudentDailyTodos(db, actorId);
        return { ok: true, data: todos };
      }
      case 'initCollections': {
        if (!isInternal) {
          const actor = await requireActiveUser(db, actorId);
          if (actor.baseRole !== 'system_admin') {
            throw new PermissionDeniedError(
              '仅系统管理员或内部授权服务可执行 initCollections',
              403,
              'INIT_COLLECTIONS_FORBIDDEN'
            );
          }
        }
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
  const rawWxContext = cloud.getWXContext() ?? {};
  return createSvcCoreHandler(db)(event, {
    wxContext: {
      FROM_UNIONID: rawWxContext.FROM_UNIONID,
      UNIONID: rawWxContext.UNIONID,
      FROM_OPENID: rawWxContext.FROM_OPENID,
      OPENID: rawWxContext.OPENID,
    },
  });
}
