import { callCommand } from '../services/cloud';

export interface MpAgentReply {
  channel: string;
  text: string;
  qqNoticeText?: string;
  card?: {
    tool: string;
    data: {
      draft?: {
        id: string;
        payload: {
          title: string;
          location: string;
          onTimeGraceMinutes: number;
        };
      };
    };
  };
}

async function callSvcAgent<T>(
  action: string,
  payload: Record<string, unknown> = {},
  userId?: string
): Promise<T> {
  const res = await callCommand('svc-agent', {
    action,
    payload,
    ...(userId ? { userId } : {}),
  });
  const result = res.result as { ok?: boolean; data?: T; message?: string } | undefined;
  if (!result || result.ok === false) {
    throw new Error(result?.message ?? `调用 ${action} 失败`);
  }
  return result.data as T;
}

export function sendVoiceAgentChat(userId: string, message: string): Promise<MpAgentReply> {
  return callSvcAgent<MpAgentReply>(
    'agent.chat',
    { message, channel: 'miniprogram_voice' },
    userId
  );
}

export function confirmVoiceAgentDraft(
  userId: string,
  draftId: string
): Promise<{ qqNoticeText: string }> {
  return callSvcAgent<{ qqNoticeText: string }>('agent.confirmDraft', { draftId }, userId);
}
