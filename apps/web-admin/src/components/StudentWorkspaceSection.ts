import { ROLE_PRESETS, type RolePresetKey, type SessionProfile } from '@qingning/shared';
import type { StudentLearningDashboard, StudentTaskListItem } from '../core/api';
import { formatScopeTypeLabel, formatTaskStatusLabel } from '../core/copy';
import { el, mountChildren } from '../core/dom';

export interface StudentWorkspaceProps {
  profile: SessionProfile;
  dashboard: StudentLearningDashboard | null;
  myTasks: StudentTaskListItem[];
  activeTaskTab: 'training' | 'homework';
  submitModalTask: StudentTaskListItem | null;
  loading: boolean;
}

function computeAvgScore(scores: Array<number | null>): string {
  const valid = scores.filter((s): s is number => typeof s === 'number');
  if (valid.length === 0) return '暂无均分';
  const avg = Math.round((valid.reduce((a, b) => a + b, 0) / valid.length) * 10) / 10;
  return `均分 ${avg}`;
}

export function renderStudentWorkspaceSection(
  container: HTMLElement,
  props: StudentWorkspaceProps
): void {
  const courses = props.dashboard?.courses ?? [];
  const avgAttendance =
    courses.length > 0
      ? Math.round(courses.reduce((sum, c) => sum + c.attendance.ratePercent, 0) / courses.length)
      : 100;
  const totalTraining = courses.reduce((s, c) => s + c.training.total, 0);
  const doneTraining = courses.reduce((s, c) => s + c.training.completed, 0);
  const totalHomework = courses.reduce((s, c) => s + c.homework.total, 0);
  const doneHomework = courses.reduce((s, c) => s + c.homework.completed, 0);
  const trainingAvgText = computeAvgScore(courses.map((c) => c.training.avgScore));
  const homeworkAvgText = computeAvgScore(courses.map((c) => c.homework.avgScore));

  const caps = new Set(props.profile.capabilities);
  const quickManageEntries: Array<{ tab: string; label: string }> = [];
  if (caps.has('checkin:manage')) quickManageEntries.push({ tab: 'checkin', label: '考勤管理' });
  if (caps.has('task:manage')) quickManageEntries.push({ tab: 'tasks', label: '任务管理' });
  if (caps.has('org:manage') || caps.has('course:manage')) {
    quickManageEntries.push({ tab: 'org-course', label: '班级与名单' });
  }

  const kpiRow = el('div', { className: 'qn-kpi-grid' }, [
    el('div', { className: 'qn-kpi-card' }, [
      el('span', { className: 'qn-secondary' }, ['出勤率']),
      el('div', { className: 'qn-kpi-value' }, [`${avgAttendance}%`]),
      el('span', { className: 'qn-muted qn-num' }, [`${courses.length} 门课程`]),
    ]),
    el('div', { className: 'qn-kpi-card' }, [
      el('span', { className: 'qn-secondary' }, ['实训完成']),
      el('div', { className: 'qn-kpi-value' }, [`${doneTraining}/${totalTraining}`]),
      el('span', { className: 'qn-muted qn-num' }, [trainingAvgText]),
    ]),
    el('div', { className: 'qn-kpi-card' }, [
      el('span', { className: 'qn-secondary' }, ['作业完成']),
      el('div', { className: 'qn-kpi-value' }, [`${doneHomework}/${totalHomework}`]),
      el('span', { className: 'qn-muted qn-num' }, [homeworkAvgText]),
    ]),
    el('div', { className: 'qn-kpi-card' }, [
      el('span', { className: 'qn-secondary' }, ['班级权限']),
      el('div', { className: 'qn-kpi-value' }, [String(props.profile.scopedGrants.length)]),
      el('span', { className: 'qn-muted' }, [
        props.profile.scopedGrants.length > 0 ? '已分配协助权限' : '普通成员',
      ]),
    ]),
  ]);

  const filteredTasks = props.myTasks.filter((t) => t.category === props.activeTaskTab);

  const taskRows =
    filteredTasks.length === 0
      ? [el('div', { className: 'qn-empty' }, ['暂无相关任务'])]
      : filteredTasks.map((task) => {
          const p = task.myParticipant;
          const statusLabel = formatTaskStatusLabel(p?.status, p?.preserveOnTimeOnResubmit);
          const actionLabel =
            p?.status === 'returned'
              ? '去修改'
              : p?.status === 'graded' || p?.status === 'submitted'
                ? '查看'
                : '提交';
          return el('div', { className: 'qn-list-row' }, [
            el('div', {}, [
              el('div', { className: 'qn-strong' }, [task.title]),
              el('div', { className: 'qn-muted qn-num' }, [
                `截止 ${new Date(task.onTimeDeadline).toLocaleString()} · ${statusLabel}${p?.finalScore !== undefined ? ` · ${p.finalScore} 分` : ''}`,
              ]),
              p?.returnReason
                ? el('div', { className: 'qn-text-warn' }, [`退回说明：${p.returnReason}`])
                : null,
            ]),
            el(
              'button',
              {
                type: 'button',
                className:
                  actionLabel === '查看' ? 'qn-btn-ghost qn-btn-sm' : 'qn-btn-accent qn-btn-sm',
                'data-action': 'open-student-submit',
                'data-task-id': task.id,
              },
              [actionLabel]
            ),
          ]);
        });

  const grantPanel =
    props.profile.scopedGrants.length > 0 || quickManageEntries.length > 0
      ? el('section', { className: 'qn-panel' }, [
          el('div', { className: 'qn-panel-head' }, [
            el('h3', { className: 'qn-subtitle' }, ['班级权限与管理入口']),
            quickManageEntries.length > 0
              ? el(
                  'div',
                  { className: 'qn-row' },
                  quickManageEntries.map((entry) =>
                    el(
                      'button',
                      {
                        type: 'button',
                        className: 'qn-btn-accent qn-btn-sm',
                        'data-action': 'switch-tab',
                        'data-tab': entry.tab,
                      },
                      [entry.label]
                    )
                  )
                )
              : null,
          ]),
          ...props.profile.scopedGrants.map((grant) => {
            const presetLabel =
              grant.presetKey && grant.presetKey in ROLE_PRESETS
                ? ROLE_PRESETS[grant.presetKey as RolePresetKey].label
                : '自定义权限';
            return el('div', { className: 'qn-list-row' }, [
              el('div', {}, [
                el('div', { className: 'qn-strong' }, [
                  `${presetLabel} · ${grant.scopeName ?? formatScopeTypeLabel(grant.scopeType)}`,
                ]),
                el('div', { className: 'qn-muted qn-num' }, [
                  grant.expiresAt
                    ? `有效期至 ${new Date(grant.expiresAt).toLocaleDateString()}`
                    : '长期有效',
                ]),
              ]),
              el('span', { className: 'qn-badge' }, ['生效中']),
            ]);
          }),
        ])
      : null;

  const modalParticipant = props.submitModalTask?.myParticipant;
  const submitModal = props.submitModalTask
    ? el('div', { className: 'qn-modal-backdrop' }, [
        el('div', { className: 'qn-modal qn-modal-sm' }, [
          el('div', { className: 'qn-panel-head' }, [
            el('h3', { className: 'qn-title' }, [props.submitModalTask.title]),
            el(
              'button',
              {
                type: 'button',
                className: 'qn-btn-ghost qn-btn-sm',
                'data-action': 'close-student-submit',
              },
              ['关闭']
            ),
          ]),
          modalParticipant?.status === 'returned'
            ? el('div', { className: 'qn-banner qn-banner-success' }, [
                el('span', {}, [
                  formatTaskStatusLabel('returned', modalParticipant.preserveOnTimeOnResubmit),
                  modalParticipant.returnReason ? `：${modalParticipant.returnReason}` : '',
                ]),
              ])
            : null,
          props.submitModalTask.description
            ? el('p', { className: 'qn-secondary qn-mb-md' }, [props.submitModalTask.description])
            : null,
          el(
            'form',
            {
              'data-form': 'student-task-submit',
              'data-task-id': props.submitModalTask.id,
              className: 'qn-stack',
            },
            [
              el('label', { className: 'qn-field' }, [
                '提交内容',
                el('textarea', {
                  name: 'textContent',
                  rows: '4',
                  className: 'qn-textarea',
                  placeholder: '填写作业内容或实验说明',
                }),
              ]),
              el('label', { className: 'qn-field' }, [
                '外部链接（选填）',
                el('input', {
                  type: 'url',
                  name: 'linkUrl',
                  className: 'qn-input',
                  placeholder: 'https://',
                }),
              ]),
              el('div', { className: 'qn-row-end' }, [
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'qn-btn-ghost',
                    'data-action': 'close-student-submit',
                  },
                  ['取消']
                ),
                el(
                  'button',
                  {
                    type: 'submit',
                    className: 'qn-btn-primary',
                    disabled: props.loading,
                  },
                  [modalParticipant?.status === 'returned' ? '去修改' : '提交']
                ),
              ]),
            ]
          ),
        ]),
      ])
    : null;

  mountChildren(container, [
    kpiRow,
    grantPanel,
    el('section', { className: 'qn-panel' }, [
      el('div', { className: 'qn-panel-head' }, [
        el('h2', { className: 'qn-subtitle' }, ['我的任务']),
        el('div', { className: 'qn-segmented' }, [
          el(
            'button',
            {
              type: 'button',
              className: `qn-segmented-item${props.activeTaskTab === 'training' ? ' is-active' : ''}`,
              'data-action': 'student-task-tab',
              'data-category': 'training',
            },
            ['实训']
          ),
          el(
            'button',
            {
              type: 'button',
              className: `qn-segmented-item${props.activeTaskTab === 'homework' ? ' is-active' : ''}`,
              'data-action': 'student-task-tab',
              'data-category': 'homework',
            },
            ['作业']
          ),
        ]),
      ]),
      ...taskRows,
    ]),
    submitModal,
  ]);
}
