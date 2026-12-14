import { QINGNING_UI_TOKENS } from '@qingning/shared';
import type { AgentChatReply, TeacherDailyBrief } from '../core/api';
import { el, mountChildren } from '../core/dom';

export interface AgentChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  qqNoticeText?: string;
  card?: AgentChatReply['card'];
}

export interface AgentWorkbenchProps {
  brief: TeacherDailyBrief | null;
  messages: AgentChatMessage[];
  loading: boolean;
}

function renderBriefCard(
  label: string,
  value: number,
  actionText: string,
  actionTab: string
): HTMLElement {
  return el(
    'div',
    {
      style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 14px 16px; display: flex; flex-direction: column; justify-content: space-between; gap: 10px;`,
    },
    [
      el('div', {}, [
        el('div', { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
          label,
        ]),
        el('div', { style: `font-size: 26px; font-weight: 700; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; margin-top: 4px;` }, [
          String(value),
        ]),
      ]),
      el(
        'button',
        {
          type: 'button',
          'data-action': 'switch-tab',
          'data-tab': actionTab,
          style: `align-self: flex-start; padding: 5px 10px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-size: 12px; font-weight: 600; cursor: pointer;`,
        },
        [actionText]
      ),
    ]
  );
}

function renderDraftCard(card: NonNullable<AgentChatReply['card']>): HTMLElement | null {
  if (card.tool !== 'draft_checkin_session') return null;
  const data = card.data as {
    draft?: {
      id: string;
      status: string;
      payload: {
        title: string;
        location: string;
        onTimeGraceMinutes: number;
      };
    };
  };
  const draft = data.draft;
  if (!draft) return null;

  return el(
    'form',
    {
      'data-form': 'confirm-agent-draft',
      'data-draft-id': draft.id,
      style: `margin-top: 10px; padding: 12px; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; display: grid; gap: 8px;`,
    },
    [
      el('div', { style: 'font-size: 13px; font-weight: 700;' }, ['预填考勤确认卡片（可微调）']),
      el('div', { style: 'display: grid; grid-template-columns: 1fr 1fr 120px; gap: 8px;' }, [
        el('input', {
          type: 'text',
          name: 'title',
          value: draft.payload.title,
          style: `padding: 6px 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; font-size: 12px;`,
        }),
        el('input', {
          type: 'text',
          name: 'location',
          value: draft.payload.location,
          style: `padding: 6px 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; font-size: 12px;`,
        }),
        el('input', {
          type: 'number',
          name: 'onTimeGraceMinutes',
          value: String(draft.payload.onTimeGraceMinutes),
          style: `padding: 6px 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; font-size: 12px;`,
        }),
      ]),
      el('div', { style: 'display: flex; justify-content: flex-end;' }, [
        el(
          'button',
          {
            type: 'submit',
            style: `padding: 6px 14px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 700; font-size: 12px; cursor: pointer;`,
          },
          ['确认发布考勤']
        ),
      ]),
    ]
  );
}

/**
 * 渲染「青柠助教主工作台」（Web 教师端默认首页）。
 */
export function renderAgentWorkbenchSection(
  container: HTMLElement,
  props: AgentWorkbenchProps
): void {
  const briefCards = props.brief
    ? el('div', { style: 'display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; margin-bottom: 18px;' }, [
        renderBriefCard('授课中课程', props.brief.activeCourseCount, '管理课程与组织', 'org-course'),
        renderBriefCard('待审批请假', props.brief.pendingLeaveCount, '前往审批请假', 'checkin'),
        renderBriefCard('存在未交/退回任务', props.brief.pendingSubmitTaskCount, '查看作业进度', 'homework'),
        renderBriefCard('已收齐待批任务', props.brief.readyToGradeCount, '进入批改台', 'training'),
      ])
    : el(
        'div',
        {
          style: `padding: 16px; border-radius: 10px; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; margin-bottom: 18px; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};`,
        },
        ['登录后将自动加载今日教学待办简报；也可直接通过下方助教对话查询或发起考勤。']
      );

  const quickPrompts = el('div', { style: 'display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px;' }, [
    ...[
      '生成今日待办简报',
      '帮我发起考勤',
      '查一下最近考勤谁未到',
      '查一下未交和被退回名单',
    ].map((promptText) =>
      el(
        'button',
        {
          type: 'button',
          'data-action': 'agent-quick-prompt',
          'data-prompt': promptText,
          style: `padding: 6px 12px; border-radius: 999px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-size: 12px; cursor: pointer;`,
        },
        [promptText]
      )
    ),
  ]);

  const chatStream = el(
    'div',
    {
      style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 16px; min-height: 220px; display: grid; gap: 12px; margin-bottom: 12px;`,
    },
    props.messages.length === 0
      ? [
          el('div', { style: `font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; text-align: center; padding: 40px 0;` }, [
            '点击上方快捷指令或输入教学指令，青柠助教将基于真实数据库返回结果并生成可一键复制的 QQ 群通知文案。',
          ]),
        ]
      : props.messages.map((msg) =>
          el(
            'div',
            {
              style:
                msg.role === 'user'
                  ? `justify-self: end; max-width: 80%; padding: 10px 14px; border-radius: 10px; background: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; color: #ffffff; font-size: 13px;`
                  : `justify-self: start; width: 100%; padding: 12px 14px; border-radius: 10px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; font-size: 13px; box-sizing: border-box;`,
            },
            [
              el('div', { style: 'white-space: pre-wrap;' }, [msg.text]),
              msg.card ? renderDraftCard(msg.card) : null,
              msg.qqNoticeText
                ? el('div', { style: 'margin-top: 10px; display: flex; justify-content: flex-end;' }, [
                    el(
                      'button',
                      {
                        type: 'button',
                        'data-action': 'copy-qq-notice',
                        'data-text': msg.qqNoticeText,
                        style: `padding: 5px 12px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-size: 12px; font-weight: 600; cursor: pointer;`,
                      },
                      ['一键复制发 QQ 群']
                    ),
                  ])
                : null,
            ]
          )
        )
  );

  const chatInputForm = el(
    'form',
    {
      'data-form': 'agent-chat-submit',
      style: 'display: flex; gap: 10px;',
    },
    [
      el('input', {
        type: 'text',
        name: 'message',
        placeholder: '输入指令，如：发起计科2601班考勤 / 查未交名单…',
        required: true,
        style: `flex: 1; padding: 10px 12px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 8px; font-size: 13px;`,
      }),
      el(
        'button',
        {
          type: 'submit',
          disabled: props.loading,
          style: `padding: 10px 18px; border-radius: 8px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 700; cursor: pointer;`,
        },
        ['发送给助教']
      ),
    ]
  );

  mountChildren(container, [
    el('h2', { style: `margin: 0 0 12px; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
      '青柠教师助教主工作台',
    ]),
    briefCards,
    quickPrompts,
    chatStream,
    chatInputForm,
  ]);
}
