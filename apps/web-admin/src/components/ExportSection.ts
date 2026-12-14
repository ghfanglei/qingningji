import { QINGNING_UI_TOKENS, type Organization } from '@qingning/shared';
import type {
  CheckinSessionItem,
  CourseWithOrgs,
  TaskDefinitionItem,
} from '../core/api';
import { el, mountChildren } from '../core/dom';

export interface ExportSectionProps {
  courses: CourseWithOrgs[];
  organizations: Organization[];
  sessions: CheckinSessionItem[];
  tasks: TaskDefinitionItem[];
  loading: boolean;
}

/**
 * 渲染「五合一综合 Excel 导出」视图。
 */
export function renderExportSection(container: HTMLElement, props: ExportSectionProps): void {
  const trainings = props.tasks.filter((t) => t.category === 'training');
  const homeworks = props.tasks.filter((t) => t.category === 'homework');

  const checkboxList = (
    name: string,
    title: string,
    items: Array<{ id: string; label: string }>
  ) =>
    el(
      'div',
      {
        style: `padding: 12px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 8px; background: #ffffff;`,
      },
      [
        el('div', { style: 'font-size: 13px; font-weight: 700; margin-bottom: 8px;' }, [title]),
        items.length === 0
          ? el('div', { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
              '暂无可选项',
            ])
          : el(
              'div',
              { style: 'display: grid; gap: 6px; max-height: 180px; overflow-y: auto;' },
              items.map((item) =>
                el('label', { style: 'display: flex; align-items: center; gap: 6px; font-size: 13px; cursor: pointer;' }, [
                  el('input', { type: 'checkbox', name, value: item.id, checked: true }),
                  item.label,
                ])
              )
            ),
      ]
    );

  const form = el(
    'form',
    {
      'data-form': 'export-five-in-one',
      style: 'display: grid; gap: 14px;',
    },
    [
      el('div', { style: 'display: grid; grid-template-columns: 1fr 1fr; gap: 10px;' }, [
        el(
          'select',
          {
            name: 'courseId',
            style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; background: #ffffff;`,
          },
          [
            el('option', { value: '' }, ['不限课程（按组织或所选场次）']),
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
            el('option', { value: '' }, ['按所选场次自动汇总学生']),
            ...props.organizations.map((o) => el('option', { value: o.id }, [o.name])),
          ]
        ),
      ]),
      el('div', { style: 'display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 12px;' }, [
        checkboxList(
          'checkinSessionIds',
          '1. 多选考勤场次',
          props.sessions.map((s) => ({ id: s.id, label: s.title }))
        ),
        checkboxList(
          'trainingTaskIds',
          '2. 多选实训任务',
          trainings.map((t) => ({ id: t.id, label: t.title }))
        ),
        checkboxList(
          'homeworkTaskIds',
          '3. 多选作业任务',
          homeworks.map((h) => ({ id: h.id, label: h.title }))
        ),
      ]),
      el('div', { style: 'display: flex; justify-content: flex-end;' }, [
        el(
          'button',
          {
            type: 'submit',
            disabled: props.loading,
            style: `padding: 10px 20px; border-radius: 8px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 700; cursor: pointer;`,
          },
          ['导出五合一综合 Excel (.xlsx)']
        ),
      ]),
    ]
  );

  mountChildren(container, [
    el('h2', { style: `margin: 0 0 6px; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
      '五合一综合 Excel 导出引擎',
    ]),
    el('p', { style: `margin: 0 0 14px; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
      '导出单一 .xlsx 工作簿，包含：逐人综合总览、考勤与请假明细、实训提交与得分明细、作业提交与得分明细、统计口径与导出时间说明。',
    ]),
    form,
  ]);
}
