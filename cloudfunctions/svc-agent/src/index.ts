import {
  resolveRequestActor,
  signInternalAuth,
  type InternalAuthToken,
  type ServerRuntimeContext,
} from '@qingning/shared';
import {
  confirmAgentDraft,
  draftCheckinSession,
  getTeacherDailyBrief,
  queryMissingCheckin,
  queryMissingSubmissions,
  runTeacherAgentChat,
  type AgentActionDraft,
  type CheckinCreateInvoker,
} from './agent-service';
import {
  confirmAiGrades,
  getAiReviewQueue,
  processAiReviewBatch,
  startBatchAiReview,
} from './ai-review-service';
import type { AgentChannelType } from './channel-adapter';
import type { AgentDatabase } from './db';
import { createEnvChatCompletionsClient } from './llm-client';

export * from './agent-service';
export * from './ai-review-service';
export * from './channel-adapter';
export * from './db';
export * from './llm-client';

export interface SvcAgentEvent {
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

export function createSvcAgentHandler(
  db: AgentDatabase,
  invokeCheckin?: CheckinCreateInvoker
) {
  const llmClient = createEnvChatCompletionsClient();

  const defaultInvokeCheckin: CheckinCreateInvoker =
    invokeCheckin ??
    (async (input) => {
      // 运行时可通过 cloud.callFunction 调用 svc-checkin；单测可注入 mock
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const cloud = require('wx-server-sdk');
      const res = await cloud.callFunction({
        name: 'svc-checkin',
        data: {
          action: 'checkin.session.create',
          payload: input,
          _internalAuth: signInternalAuth('checkin.session.create', input.teacherId),
        },
      });
      return (res.result?.data ?? res.result ?? {}) as Record<string, unknown>;
    });

  return async (event: SvcAgentEvent = {}, runtimeContext: ServerRuntimeContext = {}) => {
    const action = typeof event.action === 'string' ? event.action.trim() : '';
    if (!action) {
      return {
        ok: true,
        service: 'svc-agent',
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
      case 'agent.chat': {
        const reply = await runTeacherAgentChat(db, actorId, {
          message: String(payload.message ?? ''),
          channel: payload.channel as AgentChannelType | undefined,
          llmClient,
        });
        return { ok: true, data: reply };
      }
      case 'agent.brief': {
        const brief = await getTeacherDailyBrief(db, actorId);
        return { ok: true, data: brief };
      }
      case 'agent.queryMissingCheckin': {
        const res = await queryMissingCheckin(
          db,
          actorId,
          payload.sessionId ? String(payload.sessionId) : undefined
        );
        return { ok: true, data: res };
      }
      case 'agent.queryMissingSubmissions': {
        const res = await queryMissingSubmissions(
          db,
          actorId,
          payload.taskId ? String(payload.taskId) : undefined
        );
        return { ok: true, data: res };
      }
      case 'agent.draftCheckin': {
        const res = await draftCheckinSession(
          db,
          actorId,
          (payload.overrides as Partial<AgentActionDraft['payload']>) ?? {}
        );
        return { ok: true, data: res };
      }
      case 'agent.confirmDraft': {
        const res = await confirmAgentDraft(
          db,
          actorId,
          {
            draftId: String(payload.draftId ?? ''),
            overrides: payload.overrides as Partial<AgentActionDraft['payload']> | undefined,
          },
          defaultInvokeCheckin
        );
        return { ok: true, data: res };
      }
      case 'agent.aiReview.start': {
        const job = await startBatchAiReview(db, actorId, {
          taskId: String(payload.taskId ?? ''),
          focusPrompt: payload.focusPrompt ? String(payload.focusPrompt) : undefined,
          batchSize: payload.batchSize !== undefined ? Number(payload.batchSize) : undefined,
        });
        return { ok: true, data: job };
      }
      case 'agent.aiReview.step': {
        const job = await processAiReviewBatch(db, actorId, String(payload.jobId ?? ''), {
          llmClient,
        });
        return { ok: true, data: job };
      }
      case 'agent.aiReview.queue': {
        const queue = await getAiReviewQueue(db, actorId, String(payload.taskId ?? ''));
        return { ok: true, data: queue };
      }
      case 'agent.aiReview.confirm': {
        const res = await confirmAiGrades(db, actorId, {
          taskId: String(payload.taskId ?? ''),
          items: Array.isArray(payload.items)
            ? (payload.items as Array<{ userId: string; rawScore: number; feedback?: string }>)
            : [],
        });
        return { ok: true, data: res };
      }
      default:
        return {
          ok: true,
          service: 'svc-agent',
          timestamp: Date.now(),
        };
    }
  };
}

export async function main(event: SvcAgentEvent = {}) {
  if (!event.action) {
    return {
      ok: true,
      service: 'svc-agent',
      timestamp: Date.now(),
    };
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cloud = require('wx-server-sdk');
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const db = cloud.database() as AgentDatabase;
  const rawWxContext = cloud.getWXContext() ?? {};
  return createSvcAgentHandler(db)(event, {
    wxContext: {
      FROM_UNIONID: rawWxContext.FROM_UNIONID,
      UNIONID: rawWxContext.UNIONID,
      FROM_OPENID: rawWxContext.FROM_OPENID,
      OPENID: rawWxContext.OPENID,
    },
  });
}
