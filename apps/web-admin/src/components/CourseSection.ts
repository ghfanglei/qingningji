import type { Organization } from '@qingning/shared';
import type { CourseWithOrgs } from '../core/api';
import { el, mountChildren } from '../core/dom';

export interface CourseSectionProps {
  courses: CourseWithOrgs[];
  organizations: Organization[];
  showCreateForm: boolean;
  loading: boolean;
}

export function renderCourseSection(container: HTMLElement, props: CourseSectionProps): void {
  const createForm = props.showCreateForm
    ? el('form', { 'data-form': 'create-course', className: 'qn-form-bar' }, [
        el('label', { className: 'qn-field qn-flex-1' }, [
          '课程名称',
          el('input', {
            type: 'text',
            name: 'name',
            className: 'qn-input',
            placeholder: '如 数据结构与算法',
            required: true,
          }),
        ]),
        el('label', { className: 'qn-field qn-field-sm' }, [
          '学期',
          el('input', {
            type: 'text',
            name: 'semester',
            className: 'qn-input qn-num',
            value: '2026-2027-1',
            required: true,
          }),
        ]),
        el('label', { className: 'qn-field qn-field-sm' }, [
          '初始关联班级',
          el('select', { name: 'orgId', className: 'qn-select' }, [
            el('option', { value: '' }, ['暂不关联']),
            ...props.organizations
              .filter((o) => o.status === 'active')
              .map((o) => el('option', { value: o.id }, [o.name])),
          ]),
        ]),
        el('button', { type: 'submit', className: 'qn-btn-primary', disabled: props.loading }, [
          '创建',
        ]),
      ])
    : null;

  const courseRows =
    props.courses.length === 0
      ? [el('div', { className: 'qn-empty' }, ['暂无课程'])]
      : props.courses.map((course) => {
          const isArchived = course.status === 'archived';
          const boundIds = new Set(course.boundOrgs.map((o) => o.id));
          const available = props.organizations.filter(
            (o) => o.status === 'active' && !boundIds.has(o.id)
          );
          return el('div', { className: 'qn-list-row', 'data-course-id': course.id }, [
            el('div', { className: 'qn-flex-1' }, [
              el('div', { className: 'qn-row' }, [
                el('strong', { className: 'qn-strong' }, [course.name]),
                el('span', { className: 'qn-badge qn-num' }, [course.semester]),
                isArchived ? el('span', { className: 'qn-muted' }, ['已归档']) : null,
              ]),
              el('div', { className: 'qn-row qn-mt-sm' }, [
                ...(course.boundOrgs.length === 0
                  ? [el('span', { className: 'qn-muted' }, ['暂未关联班级'])]
                  : course.boundOrgs.map((org) =>
                      el('span', { className: 'qn-badge' }, [
                        org.name,
                        !isArchived
                          ? el(
                              'button',
                              {
                                type: 'button',
                                className: 'qn-chip-remove',
                                'data-action': 'unbind-course-org',
                                'data-course-id': course.id,
                                'data-org-id': org.id,
                                'aria-label': `移除 ${org.name}`,
                              },
                              ['×']
                            )
                          : null,
                      ])
                    )),
              ]),
              !isArchived && available.length > 0
                ? el(
                    'form',
                    {
                      'data-form': 'bind-course-org',
                      'data-course-id': course.id,
                      className: 'qn-row qn-mt-sm',
                    },
                    [
                      el(
                        'select',
                        { name: 'orgId', className: 'qn-select qn-select-auto' },
                        available.map((o) => el('option', { value: o.id }, [o.name]))
                      ),
                      el('button', { type: 'submit', className: 'qn-btn-ghost qn-btn-sm' }, [
                        '关联班级',
                      ]),
                    ]
                  )
                : null,
            ]),
            el('div', { className: 'qn-row' }, [
              el(
                'button',
                {
                  type: 'button',
                  className: 'qn-btn-ghost qn-btn-sm',
                  'data-action': 'open-perm-modal',
                  'data-scope-type': 'course',
                  'data-scope-id': course.id,
                  'data-scope-name': course.name,
                },
                ['分配权限']
              ),
              !isArchived
                ? el(
                    'button',
                    {
                      type: 'button',
                      className: 'qn-btn-ghost qn-btn-sm',
                      'data-action': 'archive-course',
                      'data-course-id': course.id,
                    },
                    ['归档']
                  )
                : null,
            ]),
          ]);
        });

  mountChildren(container, [
    el('section', { className: 'qn-panel' }, [
      el('div', { className: 'qn-panel-head' }, [
        el('h2', { className: 'qn-subtitle' }, ['课程管理']),
        el(
          'button',
          {
            type: 'button',
            className: 'qn-btn-primary qn-btn-sm',
            'data-action': 'toggle-create-course',
          },
          [props.showCreateForm ? '收起' : '新建课程']
        ),
      ]),
      createForm,
      ...courseRows,
    ]),
  ]);
}
