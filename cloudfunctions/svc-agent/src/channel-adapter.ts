export type AgentChannelType = 'web_sidebar' | 'miniprogram_voice' | 'qq_bot';

export interface AgentFormattedReply {
  channel: AgentChannelType;
  text: string;
  qqNoticeText?: string;
  card?: Record<string, unknown>;
}

export interface ChannelAdapter {
  readonly channel: AgentChannelType;
  formatReply(input: {
    text: string;
    qqNoticeText?: string;
    card?: Record<string, unknown>;
  }): AgentFormattedReply;
}

export class WebSidebarAdapter implements ChannelAdapter {
  readonly channel = 'web_sidebar' as const;

  formatReply(input: {
    text: string;
    qqNoticeText?: string;
    card?: Record<string, unknown>;
  }): AgentFormattedReply {
    return {
      channel: this.channel,
      text: input.text,
      ...(input.qqNoticeText ? { qqNoticeText: input.qqNoticeText } : {}),
      ...(input.card ? { card: input.card } : {}),
    };
  }
}

/**
 * 小程序端严格采用 Voice-in, UI-out：仅返回静音视觉卡片与可复制文案，不返回语音合成指令。
 */
export class MiniProgramVoiceAdapter implements ChannelAdapter {
  readonly channel = 'miniprogram_voice' as const;

  formatReply(input: {
    text: string;
    qqNoticeText?: string;
    card?: Record<string, unknown>;
  }): AgentFormattedReply {
    return {
      channel: this.channel,
      text: input.text,
      ...(input.qqNoticeText ? { qqNoticeText: input.qqNoticeText } : {}),
      ...(input.card ? { card: input.card } : {}),
    };
  }
}

/**
 * P2 预留 QQBotAdapter 规范接口与空实现插槽。
 */
export class QQBotAdapter implements ChannelAdapter {
  readonly channel = 'qq_bot' as const;

  formatReply(input: {
    text: string;
    qqNoticeText?: string;
    card?: Record<string, unknown>;
  }): AgentFormattedReply {
    return {
      channel: this.channel,
      text: input.qqNoticeText ?? input.text,
      ...(input.qqNoticeText ? { qqNoticeText: input.qqNoticeText } : {}),
    };
  }
}

export function getChannelAdapter(channel: AgentChannelType = 'web_sidebar'): ChannelAdapter {
  switch (channel) {
    case 'miniprogram_voice':
      return new MiniProgramVoiceAdapter();
    case 'qq_bot':
      return new QQBotAdapter();
    default:
      return new WebSidebarAdapter();
  }
}
