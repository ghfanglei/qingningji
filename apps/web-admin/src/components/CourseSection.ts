import { QINGNING_UI_TOKENS, type Organization } from '@qingning/shared';
import type { CourseWithOrgs } from '../core/api';
import { el, mountChildren } from '../core/dom';

export interface CourseSectionProps {
  courses: CourseWithOrgs[];
  organizations: Organization[];
  showCreateForm: boolean;
  loading: boolean;
}

function renderCourseCard(course: CourseWithOrgs, organizations: Organization[]): HTMLElement {
  const isArchived = course.status === 'archived';
  const boundOrgIds = new Set(course.boundOrgs.map((o) => o.id));
  const availableOrgs = organizations.filter(
    (org) => org.status === 'active' && !boundOrgIds.has(org.id)
  );

  const boundChips =
    course.boundOrgs.length === 0
      ? el('span', { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
          '尚未绑定组织，请从下方选择关联组织',
        ])
      : el(
          'div',
          { style: 'display: flex; flex-wrap: wrap; gap: 6px;' },
          course.boundOrgs.map((org) =>
            el(
              'span',
              {
                style: `display: inline-flex; align-items: center; gap: 6px; padding: 3px 10px; border-radius: 999px; font-size: 12px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
              },
              [
                `${org.name}（${org.category}）`,
                !isArchived
                  ? el(
                      'button',
                      {
                        type: 'button',
                        'data-action': 'unbind-course-org',
                        'data-course-id': course.id,
                        'data-org-id': org.id,
                        title: '解除绑定',
                        style: 'border: none; background: transparent; color: #b91c1c; cursor: pointer; font-weight: 700; padding: 0 2px;',
                      },
                      ['×']
                    )
                  : null,
              ]
            )
          )
        );

  const bindRow =
    !isArchived && availableOrgs.length > 0
      ? el(
          'form',
          {
            'data-form': 'bind-course-org',
            'data-course-id': course.id,
            style: 'display: flex; gap: 8px; align-items: center; margin-top: 10px;',
          },
          [
            el(
              'select',
              {
                name: 'orgId',
                style: `padding: 6px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; font-size: 12px; background: #ffffff;`,
              },
              availableOrgs.map((org) =>
                el('option', { value: org.id }, [`${org.name}（${org.category}）`])
              )
            ),
            el(
              'button',
              {
                type: 'submit',
                style: `padding: 6px 12px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-size: 12px; font-weight: 600; cursor: pointer;`,
              },
              ['+ 绑定组织']
            ),
          ]
        )
      : null;

  return el(
    'article',
    {
      'data-course-id': course.id,
      style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 16px;`,
    },
    [
      el('div', { style: 'display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;' }, [
        el('div', {}, [
          el('div', { style: 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap;' }, [
            el('strong', { style: `font-size: 16px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
              course.name,
            ]),
            el(
              'span',
              {
                style: `font-size: 12px; padding: 2px 8px; border-radius: 999px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; border: 1px solid ${QINGNING_UI_TOKENS.colors.border};`,
              },
              [course.semester]
            ),
            el(
              'span',
              {
                style: isArchived
                  ? 'font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #f3f4f6; color: #6b7280;'
                  : `font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #ecfccb; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600;`,
              },
              [isArchived ? '已结课归档（只读锁定）' : '授课中']
            ),
          ]),
          course.description
            ? el('p', { style: `margin: 6px 0 0; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
                course.description,
              ])
            : null,
        ]),
        el('div', { style: 'display: flex; gap: 8px;' }, [
          el(
            'button',
            {
              type: 'button',
              'data-action': 'open-perm-modal',
              'data-scope-type': 'course',
              'data-scope-id': course.id,
              'data-scope-name': course.name,
              style: `padding: 6px 12px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-size: 12px; font-weight: 600; cursor: pointer;`,
            },
            ['成员与权限']
          ),
          !isArchived
            ? el(
                'button',
                {
                  type: 'button',
                  'data-action': 'archive-course',
                  'data-course-id': course.id,
                  style: 'padding: 6px 12px; border-radius: 6px; border: 1px solid #fca5a5; background: #fef2f2; color: #b91c1c; font-size: 12px; cursor: pointer;',
                },
                ['一键结课归档']
              )
            : null,
        ]),
      ]),
      el('div', { style: 'margin-top: 12px;' }, [
        el('div', { style: `font-size: 12px; font-weight: 600; margin-bottom: 6px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
          '已绑定组织（N:N）',
        ]),
        boundChips,
        bindRow,
      ]),
    ]
  );
}

/**
 * 渲染「多课程与 N:N 组织绑定」区域。
 */
export function renderCourseSection(container: HTMLElement, props: CourseSectionProps): void {
  const activeOrgs = props.organizations.filter((o) => o.status === 'active');

  const createForm = props.showCreateForm
    ? el(
        'form',
        {
          'data-form': 'create-course',
          style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 16px; margin-bottom: 16px; display: grid; gap: 10px;`,
        },
        [
          el('div', { style: 'display: grid; grid-template-columns: 1fr 1fr; gap: 10px;' }, [
            el('input', {
              type: 'text',
              name: 'name',
              placeholder: '课程名称（如：Web 前端工程实践）',
              required: true,
              style: `padding: 8px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
            el('input', {
              type: 'text',
              name: 'semester',
              placeholder: '开课学期（如：2026-2027-1）',
              required: true,
              style: `padding: 8px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
          ]),
          el('input', {
            type: 'text',
            name: 'description',
            placeholder: '课程简介（选填）',
            style: `padding: 8px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
          }),
          activeOrgs.length > 0
            ? el('div', { style: 'display: flex; flex-wrap: wrap; gap: 10px; align-items: center;' }, [
                el('span', { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
                  '初始绑定组织（可多选）：',
                ]),
                ...activeOrgs.map((org) =>
                  el('label', { style: 'display: inline-flex; align-items: center; gap: 4px; font-size: 13px; cursor: pointer;' }, [
                    el('input', { type: 'checkbox', name: 'orgIds', value: org.id }),
                    org.name,
                  ])
                ),
              ])
            : null,
          el('div', { style: 'display: flex; justify-content: flex-end; gap: 8px;' }, [
            el(
              'button',
              {
                type: 'button',
                'data-action': 'toggle-create-course',
                style: `padding: 7px 14px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; cursor: pointer;`,
              },
              ['取消']
            ),
            el(
              'button',
              {
                type: 'submit',
                style: `padding: 7px 16px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer;`,
              },
              ['创建课程']
            ),
          ]),
        ]
      )
    : null;

  const listNode =
    props.courses.length === 0
      ? el(
          'div',
          {
            'data-role': 'empty-state',
            style: `padding: 24px; text-align: center; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.textSecondary};`,
          },
          [
            el('div', { style: 'font-size: 14px; font-weight: 600; margin-bottom: 6px;' }, [
              '暂无课程',
            ]),
            el('div', { style: 'font-size: 13px;' }, [
              '请点击右上角「新建课程」按学期创建课程，并关联任意自定义组织；结课后可一键归档锁定只读。',
            ]),
          ]
        )
      : el(
          'div',
          { style: 'display: grid; gap: 12px;' },
          props.courses.map((course) => renderCourseCard(course, props.organizations))
        );

  mountChildren(container, [
    el(
      'div',
      { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;' },
      [
        el('div', {}, [
          el('h2', { style: `margin: 0; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
            '课程管理与组织 N:N 绑定',
          ]),
          el('p', { style: `margin: 4px 0 0; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
            '支持按学期开设多门课程、绑定或解绑多个自定义组织，结课归档后自动锁定只读。',
          ]),
        ]),
        el(
          'button',
          {
            type: 'button',
            'data-action': 'toggle-create-course',
            disabled: props.loading,
            style: `padding: 8px 14px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer;`,
          },
          [props.showCreateForm ? '收起表单' : '+ 新建课程']
        ),
      ]
    ),
    createForm,
    listNode,
  ]);
}
