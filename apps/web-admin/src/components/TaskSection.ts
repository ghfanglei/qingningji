import { QINGNING_UI_TOKENS, type Organization } from '@qingning/shared';
import type {
  AiReviewQueueResponse,
  CourseWithOrgs,
  TaskDefinitionItem,
  TaskGradingDetail,
  TaskParticipantItem,
} from '../core/api';
import { el, mountChildren } from '../core/dom';

export type TaskStatusFilter =
  | 'all'
  | 'submitted'
  | 'not_submitted'
  | 'late'
  | 'pending_grade'
  | 'graded'
  | 'returned';

export interface TaskSectionProps {
  category: 'training' | 'homework';
  tasks: TaskDefinitionItem[];
  activeDetail: TaskGradingDetail | null;
  statusFilter: TaskStatusFilter;
  courses: CourseWithOrgs[];
  organizations: Organization[];
  returnTarget: { taskId: string; userId: string } | null;
  gradeTarget: { taskId: string; userId: string } | null;
  aiQueue: AiReviewQueueResponse | null;
  loading: boolean;
}

const FILTER_LABELS: Array<{ key: TaskStatusFilter; label: string }> = [
  { key: 'all', label: '全部' },
  { key: 'submitted', label: '已交' },
  { key: 'not_submitted', label: '未交' },
  { key: 'late', label: '延期' },
  { key: 'pending_grade', label: '待批' },
  { key: 'graded', label: '已批' },
  { key: 'returned', label: '已退回' },
];

function matchesFilter(p: TaskParticipantItem, filter: TaskStatusFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'submitted':
      return p.latestVersion > 0;
    case 'not_submitted':
      return p.status === 'not_submitted';
    case 'late':
      return p.latestVersion > 0 && p.isOnTime === false;
    case 'pending_grade':
      return p.status === 'submitted';
    case 'graded':
      return p.status === 'graded';
    case 'returned':
      return p.status === 'returned';
  }
}

/**
 * 渲染「实训管理」或「作业管理」双栏复用组件。
 */
export function renderTaskSection(container: HTMLElement, props: TaskSectionProps): void {
  const titleLabel = props.category === 'training' ? '实训管理' : '作业管理';
  const filteredTasks = props.tasks.filter((t) => t.category === props.category);

  const createForm = el(
    'form',
    {
      'data-form': 'create-task',
      'data-category': props.category,
      style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 16px; margin-bottom: 16px; display: grid; gap: 10px;`,
    },
    [
      el('div', { style: 'font-size: 14px; font-weight: 700;' }, [
        `发布新${props.category === 'training' ? '实训' : '作业'}任务`,
      ]),
      el('div', { style: 'display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 8px;' }, [
        el('input', {
          type: 'text',
          name: 'title',
          placeholder: '任务标题',
          required: true,
          style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
        }),
        el(
          'select',
          {
            name: 'courseId',
            style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; background: #ffffff;`,
          },
          [
            el('option', { value: '' }, ['按组织下发（不选课程）']),
            ...props.courses.map((c) => el('option', { value: c.id }, [`${c.name} (${c.semester})`])),
          ]
        ),
        el(
          'select',
          {
            name: 'orgId',
            style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; background: #ffffff;`,
          },
          [
            el('option', { value: '' }, ['按课程全部绑定组织']),
            ...props.organizations.map((o) => el('option', { value: o.id }, [o.name])),
          ]
        ),
      ]),
      el('div', { style: 'display: grid; grid-template-columns: 2fr 1fr 1fr; gap: 8px; align-items: center;' }, [
        el('input', {
          type: 'text',
          name: 'rubric',
          placeholder: '评分细则（选填）',
          style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
        }),
        el('label', { style: 'display: flex; align-items: center; gap: 6px; font-size: 12px;' }, [
          el('input', { type: 'checkbox', name: 'allowLate', checked: true }),
          '允许延期（0.8系数）',
        ]),
        el(
          'button',
          {
            type: 'submit',
            style: `padding: 8px 16px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer;`,
          },
          [`发布${props.category === 'training' ? '实训' : '作业'}`]
        ),
      ]),
    ]
  );

  const taskList =
    filteredTasks.length === 0
      ? el(
          'div',
          {
            style: `padding: 24px; text-align: center; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; font-size: 13px;`,
          },
          [`暂无${titleLabel}任务，请使用上方表单发布。`]
        )
      : el(
          'div',
          { style: 'display: grid; gap: 10px; margin-bottom: 16px;' },
          filteredTasks.map((t) =>
            el(
              'div',
              {
                style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center;`,
              },
              [
                el('div', {}, [
                  el('strong', { style: `color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
                    t.title,
                  ]),
                  el('div', { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; margin-top: 4px;` }, [
                    `快照人数：${t.participantSnapshot.length} ｜ 准时系数 ${t.onTimeCoef} / 延期系数 ${t.lateCoef}`,
                  ]),
                ]),
                el(
                  'button',
                  {
                    type: 'button',
                    'data-action': 'view-task-detail',
                    'data-task-id': t.id,
                    style: `padding: 6px 12px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; cursor: pointer; font-size: 12px; font-weight: 600;`,
                  },
                  ['进入批改台']
                ),
              ]
            )
          )
        );

  let gradingPanel: HTMLElement | null = null;
  if (props.activeDetail && props.activeDetail.task.category === props.category) {
    const detail = props.activeDetail;
    const filteredParticipants = detail.participants.filter((p) =>
      matchesFilter(p, props.statusFilter)
    );

    const aiQueueBlock =
      props.aiQueue &&
      (props.aiQueue.job ||
        props.aiQueue.needsManualReview.length > 0 ||
        props.aiQueue.highConfidence.length > 0)
        ? el(
            'div',
            {
              style: `margin-top: 14px; padding: 14px; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground};`,
            },
            [
              el('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px;' }, [
                el('strong', { style: `font-size: 14px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
                  `AI 初评分档审阅队列${props.aiQueue.job ? `（进度 ${props.aiQueue.job.processedCount}/${props.aiQueue.job.totalCount} · ${props.aiQueue.job.status}）` : ''}`,
                ]),
                props.aiQueue.highConfidence.length > 0
                  ? el(
                      'button',
                      {
                        type: 'button',
                        'data-action': 'confirm-high-confidence-ai',
                        'data-task-id': detail.task.id,
                        style: `padding: 6px 12px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; color: #ffffff; font-size: 12px; font-weight: 600; cursor: pointer;`,
                      },
                      [`一键批量确认高置信度 (${props.aiQueue.highConfidence.length} 份)`]
                    )
                  : null,
              ]),
              props.aiQueue.needsManualReview.length > 0
                ? el(
                    'div',
                    {
                      style: 'margin-bottom: 12px; padding: 10px; border-radius: 8px; background: #fef2f2; border: 1px solid #fca5a5;',
                    },
                    [
                      el('div', { style: 'font-size: 13px; font-weight: 700; color: #b91c1c; margin-bottom: 6px;' }, [
                        `需人工重点复核（置顶 · ${props.aiQueue.needsManualReview.length} 份）`,
                      ]),
                      ...props.aiQueue.needsManualReview.map((p) =>
                        el('div', { style: 'font-size: 12px; color: #b91c1c; padding: 4px 0;' }, [
                          `学生 ${p.userId} ｜ AI建议分：${p.aiSuggestedScore ?? '-'} ｜ ${p.aiFeedback ?? ''}`,
                        ])
                      ),
                    ]
                  )
                : null,
              props.aiQueue.highConfidence.length > 0
                ? el(
                    'div',
                    { style: 'display: grid; gap: 6px;' },
                    props.aiQueue.highConfidence.map((p) =>
                      el(
                        'div',
                        {
                          style: 'font-size: 12px; padding: 6px 10px; background: #ffffff; border-radius: 6px; display: flex; justify-content: space-between;',
                        },
                        [
                          el('span', {}, [
                            `学生 ${p.userId} ｜ AI建议分：${p.aiSuggestedScore ?? '-'} ｜ ${p.aiFeedback ?? ''}`,
                          ]),
                          el('span', { style: 'color: #175238; font-weight: 600;' }, [
                            p.status === 'graded' ? `已入库 (${p.finalScore})` : '待确认入库',
                          ]),
                        ]
                      )
                    )
                  )
                : null,
            ]
          )
        : null;

    gradingPanel = el(
      'div',
      {
        style: `background: #ffffff; border: 2px solid ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; border-radius: 10px; padding: 16px;`,
      },
      [
        aiQueueBlock,
        el('div', { style: 'display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px; margin-bottom: 12px;' }, [
          el('div', { style: 'display: flex; align-items: center; gap: 10px;' }, [
            el('strong', { style: 'font-size: 15px;' }, [`批改台 · ${detail.task.title}`]),
            el(
              'button',
              {
                type: 'button',
                'data-action': 'start-ai-review',
                'data-task-id': detail.task.id,
                disabled: props.loading,
                style: `padding: 5px 12px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; font-size: 12px; cursor: pointer;`,
              },
              ['发起整班异步 AI 初评']
            ),
          ]),
          el(
            'div',
            { style: 'display: flex; gap: 6px; flex-wrap: wrap;' },
            FILTER_LABELS.map((f) =>
              el(
                'button',
                {
                  type: 'button',
                  'data-action': 'filter-task-participants',
                  'data-filter': f.key,
                  style:
                    props.statusFilter === f.key
                      ? `padding: 4px 10px; border-radius: 999px; border: none; background: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; color: #ffffff; font-size: 12px; cursor: pointer;`
                      : `padding: 4px 10px; border-radius: 999px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; font-size: 12px; cursor: pointer;`,
                },
                [f.label]
              )
            )
          ),
        ]),
        filteredParticipants.length === 0
          ? el('div', { style: `font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
              '当前筛选条件下暂无学生记录。',
            ])
          : el(
              'div',
              { style: 'display: grid; gap: 10px;' },
              filteredParticipants.map((p) => {
                const latestSub = detail.submissions.find(
                  (s) => s.userId === p.userId && s.version === p.latestVersion
                );
                return el(
                  'div',
                  {
                    style: `padding: 12px; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground};`,
                  },
                  [
                    el('div', { style: 'display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;' }, [
                      el('div', { style: 'font-size: 13px;' }, [
                        el('strong', {}, [`学生 ${p.userId}`]),
                        ` ｜ 版本 v${p.latestVersion} ｜ 状态：${p.status}`,
                        p.finalScore !== undefined ? ` ｜ 最终分：${p.finalScore}` : '',
                      ]),
                      p.latestVersion > 0
                        ? el('div', { style: 'display: flex; gap: 6px;' }, [
                            el(
                              'button',
                              {
                                type: 'button',
                                'data-action': 'open-return-modal',
                                'data-task-id': detail.task.id,
                                'data-user-id': p.userId,
                                style: 'padding: 5px 10px; border-radius: 6px; border: 1px solid #fca5a5; background: #fef2f2; color: #b91c1c; font-size: 12px; cursor: pointer;',
                              },
                              ['退回修改']
                            ),
                            el(
                              'button',
                              {
                                type: 'button',
                                'data-action': 'open-grade-modal',
                                'data-task-id': detail.task.id,
                                'data-user-id': p.userId,
                                style: `padding: 5px 10px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; font-size: 12px; cursor: pointer;`,
                              },
                              ['人工评分']
                            ),
                          ])
                        : null,
                    ]),
                    latestSub
                      ? el('div', { style: 'margin-top: 6px; font-size: 12px; color: #4A6356;' }, [
                          latestSub.textContent ? `内容：${latestSub.textContent}` : '',
                          latestSub.linkUrl ? ` ｜ 链接：${latestSub.linkUrl}` : '',
                          ...latestSub.attachments.map((att) =>
                            el(
                              'button',
                              {
                                type: 'button',
                                'data-action': 'preview-task-file',
                                'data-file-id': att.fileId,
                                style: 'margin-left: 8px; text-decoration: underline; border: none; background: transparent; color: #175238; cursor: pointer; font-size: 12px;',
                              },
                              [`预览附件：${att.fileName}`]
                            )
                          ),
                        ])
                      : null,
                    props.returnTarget?.userId === p.userId
                      ? el(
                          'form',
                          {
                            'data-form': 'return-task',
                            'data-task-id': detail.task.id,
                            'data-user-id': p.userId,
                            style: 'margin-top: 8px; padding: 10px; background: #ffffff; border-radius: 6px; display: grid; gap: 8px;',
                          },
                          [
                            el('input', {
                              type: 'text',
                              name: 'reason',
                              placeholder: '退回修改原因（必填）',
                              required: true,
                              style: `padding: 6px 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; font-size: 12px;`,
                            }),
                            el('label', { style: 'display: flex; align-items: center; gap: 6px; font-size: 12px;' }, [
                              el('input', { type: 'checkbox', name: 'preserveOnTimeOnResubmit', checked: true }),
                              '保留准时计分资格（勾选则重交仍按准时系数算分）',
                            ]),
                            el('div', { style: 'display: flex; gap: 6px; justify-content: flex-end;' }, [
                              el(
                                'button',
                                { type: 'button', 'data-action': 'cancel-task-modal', style: 'padding: 4px 10px; font-size: 12px;' },
                                ['取消']
                              ),
                              el(
                                'button',
                                {
                                  type: 'submit',
                                  style: 'padding: 4px 10px; border: none; background: #dc2626; color: #ffffff; border-radius: 6px; font-size: 12px; cursor: pointer;',
                                },
                                ['确认退回']
                              ),
                            ]),
                          ]
                        )
                      : null,
                    props.gradeTarget?.userId === p.userId
                      ? el(
                          'form',
                          {
                            'data-form': 'grade-task',
                            'data-task-id': detail.task.id,
                            'data-user-id': p.userId,
                            style: 'margin-top: 8px; padding: 10px; background: #ffffff; border-radius: 6px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap;',
                          },
                          [
                            el('input', {
                              type: 'number',
                              name: 'rawScore',
                              min: '0',
                              max: '100',
                              placeholder: '原始分 (0-100)',
                              required: true,
                              style: `padding: 6px 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; font-size: 12px; width: 120px;`,
                            }),
                            el('input', {
                              type: 'text',
                              name: 'feedback',
                              placeholder: '评语（选填）',
                              style: `padding: 6px 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; font-size: 12px; flex: 1;`,
                            }),
                            el(
                              'button',
                              {
                                type: 'submit',
                                style: `padding: 6px 12px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; border-radius: 6px; font-size: 12px; cursor: pointer;`,
                              },
                              ['提交评分']
                            ),
                            el(
                              'button',
                              { type: 'button', 'data-action': 'cancel-task-modal', style: 'padding: 6px 10px; font-size: 12px;' },
                              ['取消']
                            ),
                          ]
                        )
                      : null,
                  ]
                );
              })
            ),
      ]
    );
  }

  mountChildren(container, [
    el('h2', { style: `margin: 0 0 12px; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
      titleLabel,
    ]),
    createForm,
    taskList,
    gradingPanel,
  ]);
}
