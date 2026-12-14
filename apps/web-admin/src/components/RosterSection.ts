import { QINGNING_UI_TOKENS } from '@qingning/shared';
import type { RosterImportPreview, RosterPreviewRow, RosterStudentItem } from '../core/api';
import { el, mountChildren } from '../core/dom';

export interface RosterSectionProps {
  preview: RosterImportPreview | null;
  students: RosterStudentItem[];
  unbindTargetUserId: string | null;
  loading: boolean;
}

function renderStatBadge(label: string, value: number, danger = false): HTMLElement {
  return el(
    'div',
    {
      style: danger
        ? 'padding: 10px 14px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c;'
        : `padding: 10px 14px; border-radius: 8px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
    },
    [
      el('div', { style: 'font-size: 12px; opacity: 0.85;' }, [label]),
      el('div', { style: 'font-size: 20px; font-weight: 700; margin-top: 2px;' }, [String(value)]),
    ]
  );
}

function renderPreviewRow(row: RosterPreviewRow): HTMLElement {
  const isConflict = row.action === 'conflict';
  const actionLabel =
    row.action === 'create_student'
      ? '新增学生'
      : row.action === 'merge_existing'
        ? '智能合并（追加组织）'
        : '冲突拦截';

  return el(
    'tr',
    {
      style: isConflict
        ? 'background: #fef2f2; color: #b91c1c; font-weight: 600;'
        : 'background: #ffffff;',
    },
    [
      el('td', { style: `padding: 8px 10px; border-bottom: 1px solid ${QINGNING_UI_TOKENS.colors.border};` }, [
        String(row.rowIndex),
      ]),
      el('td', { style: `padding: 8px 10px; border-bottom: 1px solid ${QINGNING_UI_TOKENS.colors.border};` }, [
        row.studentNo || '—',
      ]),
      el('td', { style: `padding: 8px 10px; border-bottom: 1px solid ${QINGNING_UI_TOKENS.colors.border};` }, [
        row.name || '—',
      ]),
      el('td', { style: `padding: 8px 10px; border-bottom: 1px solid ${QINGNING_UI_TOKENS.colors.border};` }, [
        row.orgName || '—',
      ]),
      el('td', { style: `padding: 8px 10px; border-bottom: 1px solid ${QINGNING_UI_TOKENS.colors.border};` }, [
        actionLabel,
      ]),
      el('td', { style: `padding: 8px 10px; border-bottom: 1px solid ${QINGNING_UI_TOKENS.colors.border};` }, [
        row.conflictReason ?? '正常',
      ]),
    ]
  );
}

/**
 * 渲染「Excel 学号智能导入与误认领解绑」区域。
 */
export function renderRosterSection(container: HTMLElement, props: RosterSectionProps): void {
  const previewBlock = props.preview
    ? el(
        'div',
        {
          style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 16px; margin-bottom: 20px;`,
        },
        [
          el('div', { style: 'display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin-bottom: 14px;' }, [
            renderStatBadge('新增学生', props.preview.summary.newStudentCount),
            renderStatBadge('合并已有学生', props.preview.summary.mergeStudentCount),
            renderStatBadge('新建组织', props.preview.summary.newOrgCount),
            renderStatBadge(
              '冲突异常行',
              props.preview.summary.conflictCount,
              props.preview.summary.conflictCount > 0
            ),
          ]),
          props.preview.conflicts.length > 0
            ? el(
                'div',
                {
                  style: 'margin-bottom: 12px; padding: 10px 14px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; color: #b91c1c; font-size: 13px; font-weight: 600;',
                },
                [
                  `检测到 ${props.preview.conflicts.length} 条学号/姓名冲突异常行，已禁止提交写入半截脏数据，请修正 Excel 后重新上传。`,
                ]
              )
            : null,
          el('div', { style: 'overflow-x: auto;' }, [
            el('table', { style: 'width: 100%; border-collapse: collapse; font-size: 13px;' }, [
              el('thead', {}, [
                el('tr', { style: `background: ${QINGNING_UI_TOKENS.colors.lightBackground}; text-align: left;` }, [
                  el('th', { style: 'padding: 8px 10px;' }, ['行号']),
                  el('th', { style: 'padding: 8px 10px;' }, ['学号']),
                  el('th', { style: 'padding: 8px 10px;' }, ['姓名']),
                  el('th', { style: 'padding: 8px 10px;' }, ['班级/组织名']),
                  el('th', { style: 'padding: 8px 10px;' }, ['处理方式']),
                  el('th', { style: 'padding: 8px 10px;' }, ['说明']),
                ]),
              ]),
              el(
                'tbody',
                {},
                props.preview.rows.map((row) => renderPreviewRow(row))
              ),
            ]),
          ]),
          el('div', { style: 'display: flex; justify-content: flex-end; gap: 8px; margin-top: 14px;' }, [
            el(
              'button',
              {
                type: 'button',
                'data-action': 'clear-roster-preview',
                style: `padding: 7px 14px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; cursor: pointer;`,
              },
              ['清空预览']
            ),
            el(
              'button',
              {
                type: 'button',
                'data-action': 'commit-roster-import',
                disabled: !props.preview.canCommit || props.loading,
                style: props.preview.canCommit
                  ? `padding: 7px 16px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer;`
                  : 'padding: 7px 16px; border-radius: 6px; border: none; background: #e5e7eb; color: #9ca3af; font-weight: 600; cursor: not-allowed;',
              },
              ['确认提交导入']
            ),
          ]),
        ]
      )
    : el(
        'div',
        {
          style: `padding: 20px; text-align: center; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; margin-bottom: 20px; font-size: 13px;`,
        },
        ['请先下载标准 Excel 模板，填写「学号、姓名、班级/组织名」后上传，系统将自动预览合并与冲突校验结果。']
      );

  const studentsBlock =
    props.students.length === 0
      ? el(
          'div',
          {
            style: `padding: 24px; text-align: center; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; font-size: 13px;`,
          },
          ['暂无名册学生记录，导入名册后将在此展示学生的认领状态与所属组织。']
        )
      : el(
          'div',
          { style: 'display: grid; gap: 10px;' },
          props.students.map((student) =>
            el(
              'div',
              {
                'data-student-id': student.id,
                style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 12px 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;`,
              },
              [
                el('div', {}, [
                  el('div', { style: 'display: flex; align-items: center; gap: 8px;' }, [
                    el('strong', { style: `color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
                      `${student.name}（${student.studentNo}）`,
                    ]),
                    el(
                      'span',
                      {
                        style: student.isClaimed
                          ? `font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #ecfccb; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600;`
                          : 'font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #f3f4f6; color: #6b7280;',
                      },
                      [student.isClaimed ? '已绑定微信' : '待小程序认领']
                    ),
                  ]),
                  el('div', { style: `margin-top: 4px; font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
                    student.orgNames.length > 0
                      ? `所属组织：${student.orgNames.join('、')}`
                      : '所属组织：暂无',
                  ]),
                ]),
                student.isClaimed
                  ? props.unbindTargetUserId === student.id
                    ? el(
                        'form',
                        {
                          'data-form': 'unbind-student',
                          'data-user-id': student.id,
                          style: 'display: flex; gap: 8px; align-items: center;',
                        },
                        [
                          el('input', {
                            type: 'text',
                            name: 'reason',
                            placeholder: '必填解绑原因（将记入审计日志）',
                            required: true,
                            style: `padding: 6px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; font-size: 12px; width: 220px;`,
                          }),
                          el(
                            'button',
                            {
                              type: 'submit',
                              style: 'padding: 6px 10px; border-radius: 6px; border: none; background: #dc2626; color: #ffffff; font-size: 12px; cursor: pointer;',
                            },
                            ['确认解绑']
                          ),
                          el(
                            'button',
                            {
                              type: 'button',
                              'data-action': 'cancel-unbind-student',
                              style: `padding: 6px 10px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; font-size: 12px; cursor: pointer;`,
                            },
                            ['取消']
                          ),
                        ]
                      )
                    : el(
                        'button',
                        {
                          type: 'button',
                          'data-action': 'start-unbind-student',
                          'data-user-id': student.id,
                          style: 'padding: 6px 12px; border-radius: 6px; border: 1px solid #fca5a5; background: #fef2f2; color: #b91c1c; font-size: 12px; cursor: pointer;',
                        },
                        ['误认领解绑']
                      )
                  : null,
              ]
            )
          )
        );

  mountChildren(container, [
    el(
      'div',
      { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 10px;' },
      [
        el('div', {}, [
          el('h2', { style: `margin: 0; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
            'Excel 名册智能导入与账号认领管理',
          ]),
          el('p', { style: `margin: 4px 0 0; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
            '按学号全局索引：学号与姓名一致时自动合并追加新组织；学号相同姓名不同 100% 拦截。',
          ]),
        ]),
        el('div', { style: 'display: flex; gap: 8px; align-items: center;' }, [
          el(
            'button',
            {
              type: 'button',
              'data-action': 'download-roster-template',
              style: `padding: 8px 14px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; cursor: pointer; font-size: 13px;`,
            },
            ['下载标准 Excel 模板']
          ),
          el(
            'label',
            {
              style: `padding: 8px 14px; border-radius: 6px; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer; font-size: 13px;`,
            },
            [
              '上传 .xlsx 名册',
              el('input', {
                type: 'file',
                accept: '.xlsx',
                'data-action': 'upload-roster-xlsx',
                style: 'display: none;',
              }),
            ]
          ),
        ]),
      ]
    ),
    previewBlock,
    el('h3', { style: `margin: 18px 0 10px; font-size: 15px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
      '名册学生与微信认领状态',
    ]),
    studentsBlock,
  ]);
}
