import {
  resolveRequestActor,
  type InternalAuthToken,
  type ServerRuntimeContext,
} from '@qingning/shared';
import type { CheckinDatabase } from './db';
import {
  disableCheckinDevice,
  listCheckinDevices,
  registerCheckinDevice,
  reviewCheckinDevice,
  updateCheckinDevice,
  type CheckinDeviceStatus,
} from './device-service';
import { listLeaveRequests, reviewLeaveRequest, submitLeaveRequest } from './leave-service';
import { manualSupplementCheckin, submitBeaconCheckin } from './record-service';
import {
  createCheckinSession,
  getCheckinSessionDetail,
  listCheckinSessions,
  listMyCheckinSessions,
} from './session-service';

export * from './db';
export * from './device-service';
export * from './leave-service';
export * from './permission-context';
export * from './record-service';
export * from './session-service';

export interface SvcCheckinEvent {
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

export function createSvcCheckinHandler(db: CheckinDatabase) {
  return async (event: SvcCheckinEvent = {}, runtimeContext: ServerRuntimeContext = {}) => {
    const action = typeof event.action === 'string' ? event.action.trim() : '';
    if (!action) {
      return {
        ok: true,
        service: 'svc-checkin',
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
      case 'checkin.device.register': {
        const device = await registerCheckinDevice(db, actorId, {
          name: String(payload.name ?? ''),
          uuid: String(payload.uuid ?? ''),
          major: Number(payload.major),
          minor: Number(payload.minor),
        });
        return { ok: true, data: device };
      }
      case 'checkin.device.update': {
        const device = await updateCheckinDevice(db, actorId, {
          deviceId: String(payload.deviceId ?? ''),
          name: payload.name !== undefined ? String(payload.name) : undefined,
          uuid: payload.uuid !== undefined ? String(payload.uuid) : undefined,
          major: payload.major !== undefined ? Number(payload.major) : undefined,
          minor: payload.minor !== undefined ? Number(payload.minor) : undefined,
        });
        return { ok: true, data: device };
      }
      case 'checkin.device.review': {
        const device = await reviewCheckinDevice(db, actorId, {
          deviceId: String(payload.deviceId ?? ''),
          decision: payload.decision === 'rejected' ? 'rejected' : 'approved',
          reviewRemark: payload.reviewRemark ? String(payload.reviewRemark) : undefined,
        });
        return { ok: true, data: device };
      }
      case 'checkin.device.disable': {
        const device = await disableCheckinDevice(db, actorId, {
          deviceId: String(payload.deviceId ?? ''),
          reason: payload.reason ? String(payload.reason) : undefined,
        });
        return { ok: true, data: device };
      }
      case 'checkin.device.list': {
        const devices = await listCheckinDevices(db, actorId, {
          status: payload.status as CheckinDeviceStatus | undefined,
        });
        return { ok: true, data: devices };
      }
      case 'checkin.session.create': {
        const session = await createCheckinSession(db, actorId, {
          title: String(payload.title ?? ''),
          location: String(payload.location ?? ''),
          description: payload.description ? String(payload.description) : undefined,
          courseId: payload.courseId ? String(payload.courseId) : undefined,
          orgIds: Array.isArray(payload.orgIds) ? payload.orgIds.map(String) : undefined,
          deviceId: String(payload.deviceId ?? ''),
          startAt: Number(payload.startAt),
          onTimeDeadline: Number(payload.onTimeDeadline),
          endAt: Number(payload.endAt),
        });
        return { ok: true, data: session };
      }
      case 'checkin.session.list': {
        const sessions = await listCheckinSessions(db, actorId, {
          courseId: payload.courseId ? String(payload.courseId) : undefined,
          status:
            payload.status === 'active' || payload.status === 'closed'
              ? payload.status
              : undefined,
        });
        return { ok: true, data: sessions };
      }
      case 'checkin.session.mine': {
        const sessions = await listMyCheckinSessions(db, actorId);
        return { ok: true, data: sessions };
      }
      case 'checkin.session.detail': {
        const detail = await getCheckinSessionDetail(
          db,
          actorId,
          String(payload.sessionId ?? '')
        );
        return { ok: true, data: detail };
      }
      case 'checkin.record.submit': {
        const result = await submitBeaconCheckin(db, actorId, {
          sessionId: String(payload.sessionId ?? ''),
          uuid: String(payload.uuid ?? ''),
          major: Number(payload.major),
          minor: Number(payload.minor),
        });
        return { ok: true, data: result };
      }
      case 'checkin.record.supplement': {
        const record = await manualSupplementCheckin(db, actorId, {
          sessionId: String(payload.sessionId ?? ''),
          targetUserId: String(payload.targetUserId ?? ''),
          status: payload.status === 'late' ? 'late' : 'on_time',
          reason: String(payload.reason ?? ''),
        });
        return { ok: true, data: record };
      }
      case 'checkin.leave.submit': {
        const leave = await submitLeaveRequest(db, actorId, {
          sessionId: String(payload.sessionId ?? ''),
          reason: String(payload.reason ?? ''),
          proofFileIds: Array.isArray(payload.proofFileIds)
            ? payload.proofFileIds.map(String)
            : undefined,
        });
        return { ok: true, data: leave };
      }
      case 'checkin.leave.review': {
        const leave = await reviewLeaveRequest(db, actorId, {
          leaveRequestId: String(payload.leaveRequestId ?? ''),
          decision: payload.decision === 'rejected' ? 'rejected' : 'approved',
          reviewRemark: payload.reviewRemark ? String(payload.reviewRemark) : undefined,
        });
        return { ok: true, data: leave };
      }
      case 'checkin.leave.list': {
        const leaves = await listLeaveRequests(db, actorId, {
          sessionId: payload.sessionId ? String(payload.sessionId) : undefined,
          status: payload.status as 'pending' | 'approved' | 'rejected' | undefined,
        });
        return { ok: true, data: leaves };
      }
      default:
        return {
          ok: true,
          service: 'svc-checkin',
          timestamp: Date.now(),
        };
    }
  };
}

export async function main(event: SvcCheckinEvent = {}) {
  if (!event.action) {
    return {
      ok: true,
      service: 'svc-checkin',
      timestamp: Date.now(),
    };
  }
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const cloud = require('wx-server-sdk');
  cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
  const db = cloud.database() as CheckinDatabase;
  const rawWxContext = cloud.getWXContext() ?? {};
  return createSvcCheckinHandler(db)(event, {
    wxContext: {
      FROM_UNIONID: rawWxContext.FROM_UNIONID,
      UNIONID: rawWxContext.UNIONID,
      FROM_OPENID: rawWxContext.FROM_OPENID,
      OPENID: rawWxContext.OPENID,
    },
  });
}
