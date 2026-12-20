import type { Organization } from '@qingning/shared';
import type { CheckinSessionItem, CourseWithOrgs, TaskDefinitionItem } from '../core/api';
import { el, mountChildren } from '../core/dom';

export interface ExportSectionProps {
  courses: CourseWithOrgs[];
  organizations: Organization[];
  sessions: CheckinSessionItem[];
  tasks: TaskDefinitionItem[];
  loading: boolean;
}

export function renderExportSection(container: HTMLElement, props: ExportSectionProps): void {
  const trainings = props.tasks.filter((t) => t.category === 'training');
  const homeworks = props.tasks.filter((t) => t.category === 'homework');

  const checklist = (name: string, title: string, items: Array<{ id: string; label: string }>) =>
    el('div', { className: 'qn-subbox' }, [
      el('div', { className: 'qn-subtitle qn-mb-sm' }, [title]),
      items.length === 0
        ? el('div', { className: 'qn-muted' }, ['暂无可选项'])
        : el(
            'div',
            { className: 'qn-stack-sm qn-scroll-list' },
            items.map((item) =>
              el('label', { className: 'qn-check-label' }, [
                el('input', { type: 'checkbox', name, value: item.id, checked: true }),
                item.label,
              ])
            )
          ),
    ]);

  mountChildren(container, [
    el('section', { className: 'qn-panel' }, [
      el('div', { className: 'qn-panel-head' }, [
        el('h2', { className: 'qn-subtitle' }, ['综合报表导出']),
      ]),
      el('form', { 'data-form': 'export-five-in-one', className: 'qn-stack' }, [
        el('div', { className: 'qn-grid-2' }, [
          el('label', { className: 'qn-field' }, [
            '按课程筛选',
            el('select', { name: 'courseId', className: 'qn-select' }, [
              el('option', { value: '' }, ['全部课程']),
              ...props.courses.map((c) => el('option', { value: c.id }, [c.name])),
            ]),
          ]),
          el('label', { className: 'qn-field' }, [
            '按班级筛选',
            el('select', { name: 'orgId', className: 'qn-select' }, [
              el('option', { value: '' }, ['全部班级']),
              ...props.organizations.map((o) => el('option', { value: o.id }, [o.name])),
            ]),
          ]),
        ]),
        el('div', { className: 'qn-grid-3' }, [
          checklist(
            'checkinSessionIds',
            '考勤记录',
            props.sessions.map((s) => ({ id: s.id, label: s.title }))
          ),
          checklist(
            'trainingTaskIds',
            '实训任务',
            trainings.map((t) => ({ id: t.id, label: t.title }))
          ),
          checklist(
            'homeworkTaskIds',
            '作业任务',
            homeworks.map((t) => ({ id: t.id, label: t.title }))
          ),
        ]),
        el('div', { className: 'qn-row-end' }, [
          el('button', { type: 'submit', className: 'qn-btn-primary', disabled: props.loading }, [
            '导出 Excel 报表',
          ]),
        ]),
      ]),
    ]),
  ]);
}
