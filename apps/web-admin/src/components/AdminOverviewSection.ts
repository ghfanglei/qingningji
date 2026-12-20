import type { AuditLog, BaseRole, SafeUser } from '@qingning/shared';
import {
  formatAuditActionLabel,
  formatRoleLabel,
  formatScopeTypeLabel,
  formatUserStatusLabel,
} from '../core/copy';
import { el, mountChildren } from '../core/dom';

export interface AdminOverviewProps {
  users: SafeUser[];
  auditLogs: AuditLog[];
  currentUserId: string;
  searchKeyword: string;
  roleFilter: 'all' | BaseRole;
  showCreateForm: boolean;
  loading: boolean;
}

export function renderAdminOverviewSection(
  container: HTMLElement,
  props: AdminOverviewProps
): void {
  const kw = props.searchKeyword.trim().toLowerCase();
  const filteredUsers = props.users.filter((u) => {
    if (props.roleFilter !== 'all' && u.baseRole !== props.roleFilter) {
      return false;
    }
    if (!kw) return true;
    const hay = `${u.name ?? ''} ${u.accountNo ?? ''} ${u.studentNo ?? ''}`.toLowerCase();
    return hay.includes(kw);
  });

  const createForm = props.showCreateForm
    ? el('form', { 'data-form': 'admin-create-user', className: 'qn-form-bar' }, [
        el('label', { className: 'qn-field qn-flex-1' }, [
          '账号',
          el('input', {
            type: 'text',
            name: 'accountNo',
            className: 'qn-input',
            placeholder: '请输入账号',
            required: true,
          }),
        ]),
        el('label', { className: 'qn-field qn-flex-1' }, [
          '姓名',
          el('input', {
            type: 'text',
            name: 'name',
            className: 'qn-input',
            placeholder: '真实姓名',
            required: true,
          }),
        ]),
        el('label', { className: 'qn-field qn-field-sm' }, [
          '角色',
          el('select', { name: 'baseRole', className: 'qn-select' }, [
            el('option', { value: 'teacher' }, ['教师']),
            el('option', { value: 'student' }, ['学生']),
            el('option', { value: 'system_admin' }, ['管理员']),
          ]),
        ]),
        el('label', { className: 'qn-field qn-flex-1' }, [
          '密码',
          el('input', {
            type: 'password',
            name: 'initialPassword',
            className: 'qn-input',
            placeholder: '留空默认账号后 6 位',
          }),
        ]),
        el(
          'button',
          { type: 'submit', className: 'qn-btn-primary', disabled: props.loading },
          ['创建']
        ),
      ])
    : null;

  const filterBar = el('div', { className: 'qn-toolbar' }, [
    el('input', {
      type: 'search',
      className: 'qn-input qn-input-md',
      'data-action': 'admin-search-input',
      placeholder: '搜索账号或姓名',
      value: props.searchKeyword,
    }),
    el('div', { className: 'qn-segmented' }, [
      ...(
        [
          ['all', '全部'],
          ['system_admin', '管理员'],
          ['teacher', '教师'],
          ['student', '学生'],
        ] as const
      ).map(([roleVal, label]) =>
        el(
          'button',
          {
            type: 'button',
            className: `qn-segmented-item${props.roleFilter === roleVal ? ' is-active' : ''}`,
            'data-action': 'admin-filter-role',
            'data-role-val': roleVal,
          },
          [label]
        )
      ),
    ]),
    el('span', { className: 'qn-muted qn-num qn-toolbar-end' }, [
      `共 ${filteredUsers.length} 个账号`,
    ]),
  ]);

  const userTable =
    filteredUsers.length === 0
      ? el('div', { className: 'qn-empty' }, ['暂无符合条件的账号'])
      : el('div', { className: 'qn-table-wrap' }, [
          el('table', { className: 'qn-table' }, [
            el('thead', {}, [
              el('tr', {}, [
                el('th', {}, ['账号']),
                el('th', {}, ['姓名']),
                el('th', {}, ['角色']),
                el('th', {}, ['微信']),
                el('th', {}, ['状态']),
                el('th', {}, ['操作']),
              ]),
            ]),
            el(
              'tbody',
              {},
              filteredUsers.slice(0, 100).map((u) => {
                const boundWechat = Boolean(
                  u.wechatOpenId || u.miniProgramOpenId || u.wechatUnionId || u.unionId
                );
                const isSelf = u.id === props.currentUserId;
                const isActive = u.status === 'active';
                return el('tr', {}, [
                  el('td', { className: 'qn-num qn-strong' }, [
                    u.accountNo ?? u.studentNo ?? '-',
                  ]),
                  el('td', {}, [u.name || '未命名']),
                  el('td', {}, [el('span', { className: 'qn-badge' }, [formatRoleLabel(u.baseRole)])]),
                  el('td', {}, [
                    el(
                      'span',
                      { className: `qn-status-dot${boundWechat ? ' is-success' : ''}` },
                      [boundWechat ? '已绑定' : '未绑定']
                    ),
                  ]),
                  el('td', {}, [
                    el(
                      'span',
                      { className: `qn-status-dot${isActive ? ' is-success' : ' is-danger'}` },
                      [formatUserStatusLabel(u.status)]
                    ),
                  ]),
                  el('td', {}, [
                    el('div', { className: 'qn-row' }, [
                      el(
                        'button',
                        {
                          type: 'button',
                          className: 'qn-btn-ghost qn-btn-sm',
                          'data-action': 'admin-reset-password',
                          'data-user-id': u.id,
                          disabled: props.loading,
                        },
                        ['重置密码']
                      ),
                      el(
                        'button',
                        {
                          type: 'button',
                          className: isActive
                            ? 'qn-btn-danger qn-btn-sm'
                            : 'qn-btn-accent qn-btn-sm',
                          'data-action': 'admin-toggle-status',
                          'data-user-id': u.id,
                          'data-next-status': isActive ? 'disabled' : 'active',
                          disabled: props.loading || (isSelf && isActive),
                        },
                        [isActive ? '禁用' : '启用']
                      ),
                      boundWechat
                        ? el(
                            'button',
                            {
                              type: 'button',
                              className: 'qn-btn-ghost qn-btn-sm',
                              'data-action': 'admin-unbind-wechat',
                              'data-user-id': u.id,
                              disabled: props.loading,
                            },
                            ['解绑微信']
                          )
                        : null,
                    ]),
                  ]),
                ]);
              })
            ),
          ]),
        ]);

  const auditTable =
    props.auditLogs.length === 0
      ? el('div', { className: 'qn-empty' }, ['暂无操作记录'])
      : el('div', { className: 'qn-table-wrap' }, [
          el('table', { className: 'qn-table' }, [
            el('thead', {}, [
              el('tr', {}, [
                el('th', {}, ['时间']),
                el('th', {}, ['操作']),
                el('th', {}, ['范围']),
                el('th', {}, ['说明']),
              ]),
            ]),
            el(
              'tbody',
              {},
              props.auditLogs.slice(0, 30).map((log) =>
                el('tr', {}, [
                  el('td', { className: 'qn-muted qn-num' }, [
                    new Date(log.createdAt).toLocaleString(),
                  ]),
                  el('td', { className: 'qn-strong' }, [formatAuditActionLabel(log.action)]),
                  el('td', {}, [formatScopeTypeLabel(log.scopeType)]),
                  el('td', { className: 'qn-muted' }, [log.reason ?? '-']),
                ])
              )
            ),
          ]),
        ]);

  mountChildren(container, [
    el('section', { className: 'qn-panel' }, [
      el('div', { className: 'qn-panel-head' }, [
        el('h2', { className: 'qn-title' }, ['账号与权限']),
        el('div', { className: 'qn-row' }, [
          el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-primary qn-btn-sm',
              'data-action': 'toggle-admin-create',
            },
            [props.showCreateForm ? '收起' : '新建账号']
          ),
          el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-accent qn-btn-sm',
              'data-action': 'open-perm-modal',
              'data-scope-type': 'platform',
              'data-scope-id': 'platform',
              'data-scope-name': '全平台',
            },
            ['分配权限']
          ),
        ]),
      ]),
      createForm,
      filterBar,
      userTable,
    ]),
    el('section', { className: 'qn-panel' }, [
      el('div', { className: 'qn-panel-head' }, [
        el('h3', { className: 'qn-subtitle' }, ['操作记录']),
      ]),
      auditTable,
    ]),
  ]);
}
