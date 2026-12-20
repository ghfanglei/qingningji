import {
  resolveRequestActor,
  type InternalAuthToken,
  type PermissionScopeType,
  type ServerRuntimeContext,
  type TaskCategory,
} from '@qingning/shared';
import type { TaskDatabase } from './db';
import { exportFiveInOneReport } from './export-service';
import {
  getTemporaryFilePreviewUrl,
  registerPrivateFile,
  type TemporaryUrlSigner,
} from './file-service';
import {
  createTask,
  getStudentLearningDashboard,
  getTaskGradingDetail,
  gradeTaskSubmission,
  listMyTasks,
  listTasks,
  returnTaskSubmission,
  submitTaskWork,
  type TaskAttachment,
} from './task-service';

export * from './db';
export * from './export-service';
export * from './file-service';
export * from './permission-context';
export * from './task-service';

export interface SvcTaskEvent {
  action?: string;
  payload?: Record<string, unknown>;
  /** 仅作类型声明兼容，服务端严禁信任客户端传入的 userId */
  userId?: string;
  /** 仅作类型声明兼容，服务端严禁信任客户端传入的 wxContext */
  wxContext?: {
    unionId?: string;
    miniProgramOpenId?: string;
  };
  _internalAuth?: InternalAuthToken;
}

export function createSvcTaskHandler(
  db: TaskDatabase,
  signTempUrl: TemporaryUrlSigner = async (fileId) => `https://temp-preview.local/${fileId}`
) {
  return async (event: SvcTaskEvent = {}, runtimeContext: ServerRuntimeContext = {}) => {
    const action = typeof event.action === 'string' ? event.action.trim() : '';
    if (!action) {
      return {
        ok: true,
        service: 'svc-task',
        timestamp: Date.now(),
      };
    }

    const payload = event.payload ?? {};
    const { actorId } = await resolveRequestActor(db, {
      action,
      internalAuth: event._internalAuth,
      serverWxContext: runtimeContext.wxContext,
      internalAuthSecret: runtimeContext.internalAuthSecret,
      now: runtimeContext.now ? runtimeContext.now() : undefined,
    });

    switch (action) {
      case 'task.create': {
        const task = await createTask(db, actorId, {
          category: payload.category === 'homework' ? 'homework' : 'training',
          title: String(payload.title ?? ''),
          description: payload.description ? String(payload.description) : undefined,
          courseId: payload.courseId ? String(payload.courseId) : undefined,
          orgIds: Array.isArray(payload.orgIds) ? payload.orgIds.map(String) : undefined,
          guideFileIds: Array.isArray(payload.guideFileIds)
            ? payload.guideFileIds.map(String)
            : undefined,
          rubric: payload.rubric ? String(payload.rubric) : undefined,
          onTimeDeadline: Number(payload.onTimeDeadline),
          allowLate: Boolean(payload.allowLate),
          lateDeadline:
            payload.lateDeadline !== undefined ? Number(payload.lateDeadline) : undefined,
          onTimeCoef: payload.onTimeCoef !== undefined ? Number(payload.onTimeCoef) : undefined,
          lateCoef: payload.lateCoef !== undefined ? Number(payload.lateCoef) : undefined,
        });
        return { ok: true, data: task };
      }
      case 'task.list': {
        const tasks = await listTasks(db, actorId, {
          category: payload.category as TaskCategory | undefined,
          courseId: payload.courseId ? String(payload.courseId) : undefined,
        });
        return { ok: true, data: tasks };
      }
      case 'task.mine': {
        const tasks = await listMyTasks(
          db,
          actorId,
          payload.category as TaskCategory | undefined
        );
        return { ok: true, data: tasks };
      }
      case 'task.detail': {
        const detail = await getTaskGradingDetail(db, actorId, String(payload.taskId ?? ''));
        return { ok: true, data: detail };
      }
      case 'task.submit': {
        const res = await submitTaskWork(db, actorId, {
          taskId: String(payload.taskId ?? ''),
          textContent: payload.textContent ? String(payload.textContent) : undefined,
          linkUrl: payload.linkUrl ? String(payload.linkUrl) : undefined,
          attachments: Array.isArray(payload.attachments)
            ? (payload.attachments as TaskAttachment[])
            : undefined,
          idempotencyKey: payload.idempotencyKey ? String(payload.idempotencyKey) : undefined,
        });
        return { ok: true, data: res };
      }
      case 'task.return': {
        const p = await returnTaskSubmission(db, actorId, {
          taskId: String(payload.taskId ?? ''),
          targetUserId: String(payload.targetUserId ?? ''),
          preserveOnTimeOnResubmit: Boolean(payload.preserveOnTimeOnResubmit),
          reason: String(payload.reason ?? ''),
        });
        return { ok: true, data: p };
      }
      case 'task.grade': {
        const p = await gradeTaskSubmission(db, actorId, {
          taskId: String(payload.taskId ?? ''),
          targetUserId: String(payload.targetUserId ?? ''),
          rawScore: Number(payload.rawScore),
          feedback: payload.feedback ? String(payload.feedback) : undefined,
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: p };
      }
      case 'task.file.register': {
        const rec = await registerPrivateFile(db, actorId, {
          fileId: String(payload.fileId ?? ''),
          fileName: String(payload.fileName ?? ''),
          sizeBytes: Number(payload.sizeBytes ?? 0),
          scopeType: (payload.scopeType as PermissionScopeType) ?? 'course',
          scopeId: String(payload.scopeId ?? ''),
        });
        return { ok: true, data: rec };
      }
      case 'task.file.previewUrl': {
        const preview = await getTemporaryFilePreviewUrl(
          db,
          actorId,
          String(payload.fileId ?? ''),
          signTempUrl
        );
        return { ok: true, data: preview };
      }
      case 'task.studentDashboard': {
        const dashboard = await getStudentLearningDashboard(db, actorId);
        return { ok: true, data: dashboard };
      }
      case 'task.exportData': {
        const report = await exportFiveInOneReport(db, actorId, {
          courseId: payload.courseId ? String(payload.courseId) : undefined,
          orgId: payload.orgId ? String(payload.orgId) : undefined,
          checkinSessionIds: Array.isArray(payload.checkinSessionIds)
            ? payload.checkinSessionIds.map(String)
            : [],
          trainingTaskIds: Array.isArray(payload.trainingTaskIds)
            ? payload.trainingTaskIds.map(String)
            : [],
          homeworkTaskIds: Array.isArray(payload.homeworkTaskIds)
            ? payload.homeworkTaskIds.map(String)
            : [],
        });
        return { ok: true, data: report };
      }
      default:
        return {
          ok: true,
          service: 'svc-task',
          timestamp: Date.now(),
        };
    }
  };
}

export async function main(event: SvcTaskEvent = {}) {
  if (!event.action) {
    return {
      ok: true,
      service: 'svc-task',
      timestamp: Date.now(),
    };
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cloud = require('wx-server-sdk');
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const db = cloud.database() as TaskDatabase;
  const signUrl: TemporaryUrlSigner = async (fileId, maxAge) => {
    const res = await cloud.getTempFileURL({
      fileList: [{ fileID: fileId, maxAge }],
    });
    return res.fileList?.[0]?.tempFileURL ?? '';
  };
  const rawWxContext = cloud.getWXContext() ?? {};
  return createSvcTaskHandler(db, signUrl)(event, {
    wxContext: {
      FROM_UNIONID: rawWxContext.FROM_UNIONID,
      UNIONID: rawWxContext.UNIONID,
      FROM_OPENID: rawWxContext.FROM_OPENID,
      OPENID: rawWxContext.OPENID,
    },
  });
}
