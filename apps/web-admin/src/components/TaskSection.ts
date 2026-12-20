import type { Organization } from '@qingning/shared';
import type {
  AiReviewQueueResponse,
  CourseWithOrgs,
  TaskDefinitionItem,
  TaskGradingDetail,
  TaskParticipantItem,
} from '../core/api';
import { formatTaskStatusLabel } from '../core/copy';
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
  { key: 'submitted', label: '已提交' },
  { key: 'not_submitted', label: '未提交' },
  { key: 'late', label: '迟交' },
  { key: 'pending_grade', label: '待批改' },
  { key: 'graded', label: '已发布' },
  { key: 'returned', label: '需修改' },
];

function matchesFilter(p: TaskParticipantItem, filter: TaskStatusFilter): boolean {
  switch (filter) {
    case 'all':
      return true;
    case 'submitted':
      return p.status !== 'not_submitted';
    case 'not_submitted':
      return p.status === 'not_submitted';
    case 'late':
      return p.status !== 'not_submitted' && p.isOnTime === false;
    case 'pending_grade':
      return p.status === 'submitted';
    case 'graded':
      return p.status === 'graded';
    case 'returned':
      return p.status === 'returned';
  }
}

export function renderTaskSection(container: HTMLElement, props: TaskSectionProps): void {
  const categoryLabel = props.category === 'training' ? '实训' : '作业';
  const filteredTasks = props.tasks.filter((t) => t.category === props.category);

  const createForm = el(
    'form',
    { 'data-form': 'create-task', 'data-category': props.category, className: 'qn-form-bar' },
    [
      el('label', { className: 'qn-field qn-flex-1' }, [
        `${categoryLabel}标题`,
        el('input', {
          type: 'text',
          name: 'title',
          className: 'qn-input',
          placeholder: `输入${categoryLabel}名称`,
          required: true,
        }),
      ]),
      el('label', { className: 'qn-field qn-field-sm' }, [
        '关联课程',
        el('select', { name: 'courseId', className: 'qn-select' }, [
          el('option', { value: '' }, ['不限课程']),
          ...props.courses
            .filter((c) => c.status === 'active')
            .map((c) => el('option', { value: c.id }, [c.name])),
        ]),
      ]),
      el('label', { className: 'qn-field qn-field-sm' }, [
        '关联班级',
        el('select', { name: 'orgId', className: 'qn-select' }, [
          el('option', { value: '' }, ['不限班级']),
          ...props.organizations
            .filter((o) => o.status === 'active')
            .map((o) => el('option', { value: o.id }, [o.name])),
        ]),
      ]),
      el('label', { className: 'qn-field qn-field-xs' }, [
        '截止(小时)',
        el('input', {
          type: 'number',
          name: 'dueHours',
          className: 'qn-input qn-num',
          value: '48',
          min: '1',
        }),
      ]),
      el('label', { className: 'qn-check-label' }, [
        el('input', { type: 'checkbox', name: 'allowLate', checked: true }),
        '允许迟交',
      ]),
      el('button', { type: 'submit', className: 'qn-btn-primary', disabled: props.loading }, [
        `发布${categoryLabel}`,
      ]),
    ]
  );

  const detailNode = props.activeDetail
    ? (() => {
        const detail = props.activeDetail;
        const participants = detail.participants.filter((p) =>
          matchesFilter(p, props.statusFilter)
        );
        return el('section', { className: 'qn-panel' }, [
          el('div', { className: 'qn-panel-head' }, [
            el('div', {}, [
              el('h3', { className: 'qn-subtitle' }, [detail.task.title]),
              el('div', { className: 'qn-muted qn-num' }, [
                `截止 ${new Date(detail.task.onTimeDeadline).toLocaleString()} · 共 ${detail.participants.length} 人`,
              ]),
            ]),
            el('div', { className: 'qn-row' }, [
              el(
                'button',
                {
                  type: 'button',
                  className: 'qn-btn-accent qn-btn-sm',
                  'data-action': 'start-ai-review',
                  'data-task-id': detail.task.id,
                  disabled: props.loading,
                },
                ['待复核成绩预评']
              ),
              el(
                'button',
                {
                  type: 'button',
                  className: 'qn-btn-ghost qn-btn-sm',
                  'data-action': 'close-task-detail',
                },
                ['返回列表']
              ),
            ]),
          ]),
          el('div', { className: 'qn-toolbar' }, [
            el(
              'div',
              { className: 'qn-segmented' },
              FILTER_LABELS.map((f) =>
                el(
                  'button',
                  {
                    type: 'button',
                    className: `qn-segmented-item${props.statusFilter === f.key ? ' is-active' : ''}`,
                    'data-action': 'filter-task-status',
                    'data-filter': f.key,
                  },
                  [f.label]
                )
              )
            ),
          ]),
          props.aiQueue &&
          (props.aiQueue.needsManualReview.length > 0 || props.aiQueue.highConfidence.length > 0)
            ? el('div', { className: 'qn-banner qn-banner-success' }, [
                el('span', { className: 'qn-num' }, [
                  `待复核成绩：需复核 ${props.aiQueue.needsManualReview.length} 人 · 建议通过 ${props.aiQueue.highConfidence.length} 人`,
                ]),
                props.aiQueue.highConfidence.length > 0
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'qn-btn-primary qn-btn-sm',
                        'data-action': 'confirm-ai-high',
                        'data-task-id': detail.task.id,
                      },
                      ['发布建议通过']
                    )
                  : null,
              ])
            : null,
          participants.length === 0
            ? el('div', { className: 'qn-empty' }, ['当前筛选无记录'])
            : el(
                'div',
                {},
                participants.map((p) => {
                  const isReturning =
                    props.returnTarget?.taskId === detail.task.id &&
                    props.returnTarget?.userId === p.userId;
                  const isGrading =
                    props.gradeTarget?.taskId === detail.task.id &&
                    props.gradeTarget?.userId === p.userId;
                  const statusLabel = formatTaskStatusLabel(p.status, p.preserveOnTimeOnResubmit);
                  const latestSub = detail.submissions
                    .filter((s) => s.userId === p.userId)
                    .sort((a, b) => b.version - a.version)[0];
                  return el('div', { className: 'qn-list-row' }, [
                    el('div', { className: 'qn-flex-1' }, [
                      el('div', { className: 'qn-num qn-strong' }, [
                        `${p.userId} · ${statusLabel}${p.finalScore !== undefined ? ` · ${p.finalScore} 分` : ''}`,
                      ]),
                      latestSub?.textContent
                        ? el('div', { className: 'qn-secondary' }, [latestSub.textContent])
                        : null,
                      p.aiSuggestedScore !== undefined
                        ? el('div', { className: 'qn-muted qn-num' }, [
                            `预评 ${p.aiSuggestedScore} 分（${p.aiConfidenceFlag === 'needs_manual_review' ? '需复核' : '建议通过'}）${p.aiFeedback ? ` · ${p.aiFeedback}` : ''}`,
                          ])
                        : null,
                    ]),
                    isReturning
                      ? el(
                          'form',
                          {
                            'data-form': 'submit-task-return',
                            'data-task-id': detail.task.id,
                            'data-user-id': p.userId,
                            className: 'qn-row',
                          },
                          [
                            el('input', {
                              type: 'text',
                              name: 'reason',
                              className: 'qn-input qn-input-sm',
                              placeholder: '退回说明',
                              required: true,
                            }),
                            el('label', { className: 'qn-check-label' }, [
                              el('input', {
                                type: 'checkbox',
                                name: 'preserveOnTime',
                                checked: true,
                              }),
                              '不扣迟交分',
                            ]),
                            el('button', { type: 'submit', className: 'qn-btn-danger qn-btn-sm' }, [
                              '确认退回',
                            ]),
                            el(
                              'button',
                              {
                                type: 'button',
                                className: 'qn-btn-ghost qn-btn-sm',
                                'data-action': 'cancel-task-action',
                              },
                              ['取消']
                            ),
                          ]
                        )
                      : isGrading
                        ? el(
                            'form',
                            {
                              'data-form': 'submit-task-grade',
                              'data-task-id': detail.task.id,
                              'data-user-id': p.userId,
                              className: 'qn-row',
                            },
                            [
                              el('input', {
                                type: 'number',
                                name: 'rawScore',
                                className: 'qn-input qn-input-xs qn-num',
                                value: String(p.aiSuggestedScore ?? p.rawScore ?? 90),
                                min: '0',
                                max: '100',
                                required: true,
                              }),
                              el('input', {
                                type: 'text',
                                name: 'feedback',
                                className: 'qn-input qn-input-sm',
                                value: p.aiFeedback ?? p.feedback ?? '',
                                placeholder: '评语（选填）',
                              }),
                              el('button', { type: 'submit', className: 'qn-btn-primary qn-btn-sm' }, [
                                '发布成绩',
                              ]),
                              el(
                                'button',
                                {
                                  type: 'button',
                                  className: 'qn-btn-ghost qn-btn-sm',
                                  'data-action': 'cancel-task-action',
                                },
                                ['取消']
                              ),
                            ]
                          )
                        : el('div', { className: 'qn-row' }, [
                            p.status !== 'not_submitted'
                              ? el(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'qn-btn-accent qn-btn-sm',
                                    'data-action': 'open-task-grade',
                                    'data-task-id': detail.task.id,
                                    'data-user-id': p.userId,
                                  },
                                  ['评分']
                                )
                              : null,
                            p.status === 'submitted'
                              ? el(
                                  'button',
                                  {
                                    type: 'button',
                                    className: 'qn-btn-ghost qn-btn-sm',
                                    'data-action': 'open-task-return',
                                    'data-task-id': detail.task.id,
                                    'data-user-id': p.userId,
                                  },
                                  ['退回']
                                )
                              : null,
                          ]),
                  ]);
                })
              ),
        ]);
      })()
    : null;

  mountChildren(container, [
    el('section', { className: 'qn-panel' }, [
      el('div', { className: 'qn-panel-head' }, [
        el('h2', { className: 'qn-title' }, ['任务']),
        el('div', { className: 'qn-segmented' }, [
          el(
            'button',
            {
              type: 'button',
              className: `qn-segmented-item${props.category === 'training' ? ' is-active' : ''}`,
              'data-action': 'switch-task-category',
              'data-category': 'training',
            },
            ['实训']
          ),
          el(
            'button',
            {
              type: 'button',
              className: `qn-segmented-item${props.category === 'homework' ? ' is-active' : ''}`,
              'data-action': 'switch-task-category',
              'data-category': 'homework',
            },
            ['作业']
          ),
        ]),
      ]),
      createForm,
      filteredTasks.length === 0
        ? el('div', { className: 'qn-empty' }, [`暂无${categoryLabel}任务`])
        : el(
            'div',
            {},
            filteredTasks.map((t) =>
              el('div', { className: 'qn-list-row' }, [
                el('div', {}, [
                  el('div', { className: 'qn-strong' }, [t.title]),
                  el('div', { className: 'qn-muted qn-num' }, [
                    `截止 ${new Date(t.onTimeDeadline).toLocaleString()} · 参与 ${t.participantSnapshot.length} 人`,
                  ]),
                ]),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'qn-btn-ghost qn-btn-sm',
                    'data-action': 'view-task-detail',
                    'data-task-id': t.id,
                  },
                  ['查看']
                ),
              ])
            )
          ),
    ]),
    detailNode,
  ]);
}
