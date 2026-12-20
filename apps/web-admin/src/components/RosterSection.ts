import type { RosterImportPreview, RosterPreviewRow, RosterStudentItem } from '../core/api';
import { el, mountChildren } from '../core/dom';

export interface RosterSectionProps {
  preview: RosterImportPreview | null;
  students: RosterStudentItem[];
  unbindTargetUserId: string | null;
  loading: boolean;
}

function renderPreviewRow(row: RosterPreviewRow): HTMLElement {
  const isConflict = row.action === 'conflict';
  const actionLabel =
    row.action === 'create_student'
      ? '新增学生'
      : row.action === 'merge_existing'
        ? '合并班级'
        : '冲突拦截';

  return el('tr', { className: isConflict ? 'is-conflict' : '' }, [
    el('td', { className: 'qn-num' }, [String(row.rowIndex)]),
    el('td', { className: 'qn-num qn-strong' }, [row.studentNo]),
    el('td', {}, [row.name]),
    el('td', {}, [row.orgName]),
    el('td', {}, [
      isConflict
        ? `${actionLabel}：${row.conflictReason ?? '姓名不一致'}`
        : actionLabel,
    ]),
  ]);
}

export function renderRosterSection(container: HTMLElement, props: RosterSectionProps): void {
  const previewBlock = props.preview
    ? el('div', { className: 'qn-stack qn-mb-md' }, [
        el('div', { className: 'qn-kpi-grid' }, [
          el('div', { className: 'qn-kpi-card' }, [
            el('span', { className: 'qn-secondary' }, ['总行数']),
            el('div', { className: 'qn-kpi-value' }, [String(props.preview.summary.totalRows)]),
          ]),
          el('div', { className: 'qn-kpi-card' }, [
            el('span', { className: 'qn-secondary' }, ['新增学生']),
            el('div', { className: 'qn-kpi-value' }, [
              String(props.preview.summary.newStudentCount),
            ]),
          ]),
          el('div', { className: 'qn-kpi-card' }, [
            el('span', { className: 'qn-secondary' }, ['合并已有']),
            el('div', { className: 'qn-kpi-value' }, [
              String(props.preview.summary.mergeStudentCount),
            ]),
          ]),
          el('div', { className: 'qn-kpi-card' }, [
            el('span', { className: 'qn-secondary' }, ['冲突数']),
            el(
              'div',
              {
                className: `qn-kpi-value${props.preview.summary.conflictCount > 0 ? ' is-danger' : ''}`,
              },
              [String(props.preview.summary.conflictCount)]
            ),
          ]),
        ]),
        el('div', { className: 'qn-table-wrap' }, [
          el('table', { className: 'qn-table' }, [
            el('thead', {}, [
              el('tr', {}, [
                el('th', {}, ['行号']),
                el('th', {}, ['账号']),
                el('th', {}, ['姓名']),
                el('th', {}, ['班级']),
                el('th', {}, ['校验结果']),
              ]),
            ]),
            el('tbody', {}, props.preview.rows.slice(0, 50).map(renderPreviewRow)),
          ]),
        ]),
        el('div', { className: 'qn-row-end' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-ghost qn-btn-sm',
              'data-action': 'clear-roster-preview',
            },
            ['取消预览']
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-primary qn-btn-sm',
              'data-action': 'commit-roster-import',
              disabled: !props.preview.canCommit || props.loading,
            },
            ['确认导入']
          ),
        ]),
      ])
    : null;

  const studentTable =
    props.students.length === 0
      ? el('div', { className: 'qn-empty' }, ['暂无学生名单，请上传 Excel 或 CSV 导入'])
      : el('div', { className: 'qn-table-wrap' }, [
          el('table', { className: 'qn-table' }, [
            el('thead', {}, [
              el('tr', {}, [
                el('th', {}, ['账号']),
                el('th', {}, ['姓名']),
                el('th', {}, ['班级']),
                el('th', {}, ['微信']),
                el('th', {}, ['操作']),
              ]),
            ]),
            el(
              'tbody',
              {},
              props.students.slice(0, 100).map((stu) => {
                const isUnbinding = props.unbindTargetUserId === stu.id;
                return el('tr', {}, [
                  el('td', { className: 'qn-num qn-strong' }, [stu.studentNo]),
                  el('td', {}, [stu.name]),
                  el('td', {}, [stu.orgNames.join('、') || '-']),
                  el('td', {}, [
                    el(
                      'span',
                      { className: `qn-status-dot${stu.isClaimed ? ' is-success' : ''}` },
                      [stu.isClaimed ? '已绑定' : '未绑定']
                    ),
                  ]),
                  el('td', {}, [
                    stu.isClaimed
                      ? isUnbinding
                        ? el(
                            'form',
                            {
                              'data-form': 'confirm-unbind-student',
                              'data-user-id': stu.id,
                              className: 'qn-row',
                            },
                            [
                              el('input', {
                                type: 'text',
                                name: 'reason',
                                className: 'qn-input qn-input-sm',
                                placeholder: '解绑原因',
                                required: true,
                              }),
                              el('button', { type: 'submit', className: 'qn-btn-danger qn-btn-sm' }, [
                                '确认',
                              ]),
                              el(
                                'button',
                                {
                                  type: 'button',
                                  className: 'qn-btn-ghost qn-btn-sm',
                                  'data-action': 'cancel-unbind-student',
                                },
                                ['取消']
                              ),
                            ]
                          )
                        : el(
                            'button',
                            {
                              type: 'button',
                              className: 'qn-btn-ghost qn-btn-sm',
                              'data-action': 'open-unbind-student',
                              'data-user-id': stu.id,
                            },
                            ['解绑微信']
                          )
                      : el('span', { className: 'qn-muted' }, ['-']),
                  ]),
                ]);
              })
            ),
          ]),
        ]);

  mountChildren(container, [
    el('section', { className: 'qn-panel' }, [
      el('div', { className: 'qn-panel-head' }, [
        el('h2', { className: 'qn-subtitle' }, ['名单导入']),
        el('div', { className: 'qn-row' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-ghost qn-btn-sm',
              'data-action': 'download-roster-template',
            },
            ['下载模板']
          ),
          el('label', { className: 'qn-btn-accent qn-btn-sm' }, [
            '导入名单',
            el('input', {
              type: 'file',
              accept: '.xlsx,.csv,.txt',
              className: 'qn-hidden',
              'data-action': 'upload-roster-file',
            }),
          ]),
        ]),
      ]),
      previewBlock,
      studentTable,
    ]),
  ]);
}
