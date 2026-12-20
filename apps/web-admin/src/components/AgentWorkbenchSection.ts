import type {
  AgentChatReply,
  AiReviewQueueResponse,
  TaskDefinitionItem,
  TeacherDailyBrief,
} from '../core/api';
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
  tasks: TaskDefinitionItem[];
  selectedReviewTaskId: string;
  aiQueue: AiReviewQueueResponse | null;
  loading: boolean;
}

function renderDraftCard(card: NonNullable<AgentChatReply['card']>): HTMLElement | null {
  if (card.tool !== 'draft_checkin_session') return null;
  const data = card.data as {
    draft?: {
      id: string;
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
      className: 'qn-stack qn-draft-card',
    },
    [
      el('div', { className: 'qn-subtitle' }, ['确认发起考勤']),
      el('div', { className: 'qn-grid-3' }, [
        el('label', { className: 'qn-field' }, [
          '标题',
          el('input', {
            type: 'text',
            name: 'title',
            className: 'qn-input',
            value: draft.payload.title,
          }),
        ]),
        el('label', { className: 'qn-field' }, [
          '地点',
          el('input', {
            type: 'text',
            name: 'location',
            className: 'qn-input',
            value: draft.payload.location,
          }),
        ]),
        el('label', { className: 'qn-field' }, [
          '准时分钟',
          el('input', {
            type: 'number',
            name: 'onTimeGraceMinutes',
            className: 'qn-input qn-num',
            value: String(draft.payload.onTimeGraceMinutes),
          }),
        ]),
      ]),
      el('div', { className: 'qn-row-end' }, [
        el('button', { type: 'submit', className: 'qn-btn-accent qn-btn-sm' }, ['发起考勤']),
      ]),
    ]
  );
}

/**
 * AI 助教双栏工作台：
 * 左栏：今日 4 项核心指标 + 快捷指令 + 对话流 + 80% 预填可编辑确认卡
 * 右栏：待复核成绩置顶队列（支持改分与批量发布）+ 群通知一键复制卡
 */
export function renderAgentWorkbenchSection(
  container: HTMLElement,
  props: AgentWorkbenchProps
): void {
  const kpiCards = el('div', { className: 'qn-kpi-grid' }, [
    el('div', { className: 'qn-kpi-card' }, [
      el('span', { className: 'qn-secondary' }, ['授课课程']),
      el('div', { className: 'qn-kpi-value' }, [String(props.brief?.activeCourseCount ?? 0)]),
      el(
        'button',
        {
          type: 'button',
          className: 'qn-btn-ghost qn-btn-sm',
          'data-action': 'switch-tab',
          'data-tab': 'org-course',
        },
        ['班级与名单']
      ),
    ]),
    el('div', { className: 'qn-kpi-card' }, [
      el('span', { className: 'qn-secondary' }, ['待审请假']),
      el('div', { className: 'qn-kpi-value' }, [String(props.brief?.pendingLeaveCount ?? 0)]),
      el(
        'button',
        {
          type: 'button',
          className: 'qn-btn-ghost qn-btn-sm',
          'data-action': 'switch-tab',
          'data-tab': 'checkin',
        },
        ['查看考勤']
      ),
    ]),
    el('div', { className: 'qn-kpi-card' }, [
      el('span', { className: 'qn-secondary' }, ['未交任务']),
      el('div', { className: 'qn-kpi-value' }, [String(props.brief?.pendingSubmitTaskCount ?? 0)]),
      el(
        'button',
        {
          type: 'button',
          className: 'qn-btn-ghost qn-btn-sm',
          'data-action': 'switch-tab',
          'data-tab': 'tasks',
        },
        ['查看任务']
      ),
    ]),
    el('div', { className: 'qn-kpi-card' }, [
      el('span', { className: 'qn-secondary' }, ['待批任务']),
      el('div', { className: 'qn-kpi-value' }, [String(props.brief?.readyToGradeCount ?? 0)]),
      el(
        'button',
        {
          type: 'button',
          className: 'qn-btn-ghost qn-btn-sm',
          'data-action': 'switch-tab',
          'data-tab': 'tasks',
        },
        ['进入批改']
      ),
    ]),
  ]);

  const quickPrompts = el('div', { className: 'qn-toolbar' }, [
    ...['今日待办简报', '帮我发起考勤', '查最近考勤未到名单', '查未交和需修改名单'].map(
      (promptText) =>
        el(
          'button',
          {
            type: 'button',
            className: 'qn-btn-ghost qn-btn-sm',
            'data-action': 'agent-quick-prompt',
            'data-prompt': promptText,
          },
          [promptText]
        )
    ),
  ]);

  const chatStream = el(
    'div',
    { className: 'qn-chat-stream' },
    props.messages.length === 0
      ? [el('div', { className: 'qn-empty' }, ['点击上方快捷指令或输入教学指令'])]
      : props.messages.map((msg) =>
          el(
            'div',
            { className: `qn-chat-bubble ${msg.role === 'user' ? 'is-user' : 'is-assistant'}` },
            [el('div', {}, [msg.text]), msg.card ? renderDraftCard(msg.card) : null]
          )
        )
  );

  const chatInputForm = el(
    'form',
    { 'data-form': 'agent-chat-submit', className: 'qn-row' },
    [
      el('input', {
        type: 'text',
        name: 'message',
        className: 'qn-input qn-flex-1',
        placeholder: '输入指令，如：发起考勤 / 查未交名单',
        required: true,
      }),
      el(
        'button',
        { type: 'submit', className: 'qn-btn-primary', disabled: props.loading },
        ['发送']
      ),
    ]
  );

  const leftCol = el('section', { className: 'qn-panel' }, [
    el('div', { className: 'qn-panel-head' }, [
      el('h2', { className: 'qn-subtitle' }, ['对话指令']),
    ]),
    quickPrompts,
    chatStream,
    chatInputForm,
  ]);

  const latestNotice =
    [...props.messages].reverse().find((m) => m.qqNoticeText)?.qqNoticeText ??
    props.brief?.qqNoticeText ??
    '';

  const queueItems = props.aiQueue
    ? [
        ...props.aiQueue.needsManualReview.map((p) => ({ item: p, status: '需复核' as const })),
        ...props.aiQueue.highConfidence.map((p) => ({
          item: p,
          status: p.status === 'graded' ? ('已发布' as const) : ('建议通过' as const),
        })),
      ]
    : [];

  const reviewQueuePanel = el('section', { className: 'qn-panel' }, [
    el('div', { className: 'qn-panel-head' }, [
      el('h2', { className: 'qn-subtitle' }, ['待复核成绩']),
      props.selectedReviewTaskId
        ? el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-accent qn-btn-sm',
              'data-action': 'start-ai-review',
              'data-task-id': props.selectedReviewTaskId,
              disabled: props.loading,
            },
            ['生成预评']
          )
        : null,
    ]),
    props.tasks.length > 0
      ? el('div', { className: 'qn-toolbar' }, [
          el(
            'select',
            {
              className: 'qn-select',
              'data-action': 'select-review-task',
            },
            props.tasks.map((t) =>
              el('option', { value: t.id, selected: t.id === props.selectedReviewTaskId }, [
                `${t.category === 'training' ? '实训' : '作业'} · ${t.title}`,
              ])
            )
          ),
        ])
      : null,
    queueItems.length === 0
      ? el('div', { className: 'qn-empty' }, ['暂无待复核成绩'])
      : el(
          'form',
          {
            'data-form': 'publish-review-queue',
            'data-task-id': props.selectedReviewTaskId,
          },
          [
            ...queueItems.slice(0, 12).map(({ item, status }) =>
              el('div', { className: 'qn-list-row' }, [
                el('div', { className: 'qn-flex-1' }, [
                  el('div', { className: 'qn-row' }, [
                    el('span', { className: 'qn-num qn-strong' }, [item.userId]),
                    el(
                      'span',
                      { className: status === '需复核' ? 'qn-badge qn-badge-warn' : 'qn-badge' },
                      [status]
                    ),
                  ]),
                  el('div', { className: 'qn-muted' }, [
                    item.aiFeedback ?? item.feedback ?? '无评语',
                  ]),
                ]),
                el('div', { className: 'qn-row' }, [
                  el('input', {
                    type: 'hidden',
                    name: 'userId',
                    value: item.userId,
                  }),
                  el('input', {
                    type: 'hidden',
                    name: `feedback_${item.userId}`,
                    value: item.aiFeedback ?? item.feedback ?? '',
                  }),
                  el('input', {
                    type: 'number',
                    name: `score_${item.userId}`,
                    className: 'qn-input qn-input-xs qn-num',
                    min: '0',
                    max: '100',
                    value: String(item.aiSuggestedScore ?? item.rawScore ?? 85),
                    'aria-label': `${item.userId} 分数`,
                  }),
                ]),
              ])
            ),
            el('div', { className: 'qn-row-end qn-mt-md' }, [
              el(
                'button',
                { type: 'submit', className: 'qn-btn-primary qn-btn-sm', disabled: props.loading },
                ['批量发布成绩']
              ),
            ]),
          ]
        ),
  ]);

  const noticePanel = el('section', { className: 'qn-panel' }, [
    el('div', { className: 'qn-panel-head' }, [
      el('h2', { className: 'qn-subtitle' }, ['群通知']),
      latestNotice
        ? el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-ghost qn-btn-sm',
              'data-action': 'copy-qq-notice',
              'data-text': latestNotice,
            },
            ['复制']
          )
        : null,
    ]),
    latestNotice
      ? el('div', { className: 'qn-notice-box' }, [latestNotice])
      : el('div', { className: 'qn-empty' }, ['发起考勤或查询名单后自动生成群通知']),
  ]);

  mountChildren(container, [
    kpiCards,
    el('div', { className: 'qn-dual-grid' }, [
      leftCol,
      el('div', {}, [reviewQueuePanel, noticePanel]),
    ]),
  ]);
}
