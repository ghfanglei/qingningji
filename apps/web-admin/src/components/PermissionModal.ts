import {
  PERMISSION_CODES,
  ROLE_PRESETS,
  type PermissionGrant,
  type PermissionScopeType,
} from '@qingning/shared';
import type { ScopeMemberWithGrants } from '../core/api';
import { formatRoleLabel } from '../core/copy';
import { el, mountChildren } from '../core/dom';

export interface PermissionModalProps {
  scopeType: PermissionScopeType;
  scopeId: string;
  scopeName: string;
  members: ScopeMemberWithGrants[];
  selectedMemberId: string | null;
  selectedPresetKey?: string | null;
  selectedPermissions: string[];
  expiresOption: string;
  loading: boolean;
}

export const PERMISSION_PRESETS: Record<
  string,
  { label: string; scopeTypes: readonly PermissionScopeType[]; permissions: string[] }
> = Object.fromEntries(
  Object.entries(ROLE_PRESETS).map(([key, def]) => [
    key,
    { label: def.label, scopeTypes: def.scopeTypes, permissions: [...def.permissions] },
  ])
);

const PERMISSION_LABELS: Record<string, string> = {
  [PERMISSION_CODES.PLATFORM_ORG_REQUEST_REVIEW]: '审核建班申请',
  [PERMISSION_CODES.PLATFORM_DEVICE_REVIEW]: '审核蓝牙设备',
  [PERMISSION_CODES.PLATFORM_USER_UNBIND]: '解绑微信',
  [PERMISSION_CODES.PLATFORM_ADMIN_MANAGE]: '管理账号',
  [PERMISSION_CODES.ORG_CREATE]: '新建班级',
  [PERMISSION_CODES.ORG_READ]: '查看班级',
  [PERMISSION_CODES.ORG_UPDATE]: '编辑班级',
  [PERMISSION_CODES.ORG_MEMBER_MANAGE]: '管理名单',
  [PERMISSION_CODES.ORG_PERMISSION_GRANT]: '班级分配权限',
  [PERMISSION_CODES.COURSE_CREATE]: '新建课程',
  [PERMISSION_CODES.COURSE_READ]: '查看课程',
  [PERMISSION_CODES.COURSE_UPDATE]: '编辑课程',
  [PERMISSION_CODES.COURSE_ARCHIVE]: '归档课程',
  [PERMISSION_CODES.COURSE_PERMISSION_GRANT]: '课程分配权限',
  [PERMISSION_CODES.CHECKIN_SESSION_CREATE]: '发起考勤',
  [PERMISSION_CODES.CHECKIN_SESSION_READ]: '查看考勤',
  [PERMISSION_CODES.CHECKIN_LEAVE_REVIEW]: '审批请假',
  [PERMISSION_CODES.CHECKIN_RECORD_CORRECT]: '补签与更正',
  [PERMISSION_CODES.TASK_CREATE]: '发布任务',
  [PERMISSION_CODES.TASK_READ]: '查看任务',
  [PERMISSION_CODES.TASK_GRADE]: '任务评分',
  [PERMISSION_CODES.TASK_RETURN]: '退回修改',
  [PERMISSION_CODES.STATS_READ]: '查看统计',
  [PERMISSION_CODES.STATS_EXPORT]: '导出报表',
};

const ASSIGNABLE_PERMISSION_GROUPS: Array<{ group: string; codes: string[] }> = [
  {
    group: '账号与平台',
    codes: [
      PERMISSION_CODES.PLATFORM_ORG_REQUEST_REVIEW,
      PERMISSION_CODES.PLATFORM_DEVICE_REVIEW,
      PERMISSION_CODES.PLATFORM_USER_UNBIND,
      PERMISSION_CODES.PLATFORM_ADMIN_MANAGE,
    ],
  },
  {
    group: '班级与课程',
    codes: [
      PERMISSION_CODES.ORG_CREATE,
      PERMISSION_CODES.ORG_READ,
      PERMISSION_CODES.ORG_UPDATE,
      PERMISSION_CODES.ORG_MEMBER_MANAGE,
      PERMISSION_CODES.ORG_PERMISSION_GRANT,
      PERMISSION_CODES.COURSE_CREATE,
      PERMISSION_CODES.COURSE_READ,
      PERMISSION_CODES.COURSE_UPDATE,
      PERMISSION_CODES.COURSE_ARCHIVE,
      PERMISSION_CODES.COURSE_PERMISSION_GRANT,
    ],
  },
  {
    group: '考勤',
    codes: [
      PERMISSION_CODES.CHECKIN_SESSION_CREATE,
      PERMISSION_CODES.CHECKIN_SESSION_READ,
      PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
      PERMISSION_CODES.CHECKIN_RECORD_CORRECT,
    ],
  },
  {
    group: '任务与统计',
    codes: [
      PERMISSION_CODES.TASK_CREATE,
      PERMISSION_CODES.TASK_READ,
      PERMISSION_CODES.TASK_GRADE,
      PERMISSION_CODES.TASK_RETURN,
      PERMISSION_CODES.STATS_READ,
      PERMISSION_CODES.STATS_EXPORT,
    ],
  },
];

function getGrantStatus(grant: PermissionGrant, now = Date.now()): { label: string; active: boolean } {
  if (grant.revokedAt != null) return { label: '已回收', active: false };
  if (grant.expiresAt != null && grant.expiresAt <= now) return { label: '已过期', active: false };
  return { label: '生效中', active: true };
}

export function renderPermissionModal(
  container: HTMLElement,
  props: PermissionModalProps | null
): void {
  if (!props) {
    mountChildren(container, []);
    return;
  }

  const selectedMember =
    props.members.find((m) => m.userId === props.selectedMemberId) ?? props.members[0] ?? null;

  const memberList =
    props.members.length === 0
      ? el('div', { className: 'qn-empty' }, ['当前范围暂无成员，请先导入名单'])
      : el(
          'div',
          { className: 'qn-stack-sm qn-scroll-list qn-mb-md' },
          props.members.map((member) => {
            const isSelected = selectedMember?.userId === member.userId;
            const activeCount = member.grants.filter((g) => getGrantStatus(g).active).length;
            return el(
              'button',
              {
                type: 'button',
                className: `${isSelected ? 'qn-btn-accent' : 'qn-btn-ghost'} qn-btn-choice`,
                'data-action': 'select-perm-member',
                'data-user-id': member.userId,
              },
              [
                el('span', { className: 'qn-num' }, [
                  `${member.name}${member.studentNo ? ` · ${member.studentNo}` : ''} · ${member.roleLabel ?? formatRoleLabel(member.baseRole)}`,
                ]),
                el('span', { className: 'qn-muted' }, [
                  activeCount > 0 ? `${activeCount} 条权限` : '未授权',
                ]),
              ]
            );
          })
        );

  const selectedSet = new Set(props.selectedPermissions);

  const grantEditor = selectedMember
    ? el('div', { className: 'qn-stack' }, [
        el('div', {}, [
          el('div', { className: 'qn-subtitle qn-mb-sm' }, ['角色模板']),
          el(
            'div',
            { className: 'qn-row' },
            Object.entries(PERMISSION_PRESETS)
              .filter(([, preset]) => preset.scopeTypes.includes(props.scopeType))
              .map(([key, preset]) =>
                el(
                  'button',
                  {
                    type: 'button',
                    className:
                      props.selectedPresetKey === key
                        ? 'qn-btn-accent qn-btn-sm'
                        : 'qn-btn-ghost qn-btn-sm',
                    'data-action': 'apply-perm-preset',
                    'data-preset': key,
                  },
                  [preset.label]
                )
              )
          ),
        ]),
        el('div', {}, [
          el('div', { className: 'qn-subtitle qn-mb-sm' }, ['权限项']),
          el(
            'div',
            { className: 'qn-stack-sm' },
            ASSIGNABLE_PERMISSION_GROUPS.map((grp) =>
              el('div', { className: 'qn-subbox' }, [
                el('div', { className: 'qn-subtitle qn-mb-sm' }, [grp.group]),
                el(
                  'div',
                  { className: 'qn-row' },
                  grp.codes.map((code) =>
                    el('label', { className: 'qn-check-label' }, [
                      el('input', {
                        type: 'checkbox',
                        'data-action': 'toggle-perm-code',
                        'data-code': code,
                        checked: selectedSet.has(code),
                      }),
                      PERMISSION_LABELS[code] ?? code,
                    ])
                  )
                ),
              ])
            )
          ),
        ]),
        el('div', { className: 'qn-row-between' }, [
          el('label', { className: 'qn-row' }, [
            '有效期',
            el(
              'select',
              {
                className: 'qn-select qn-select-auto',
                'data-action': 'change-perm-expiry',
              },
              [
                el('option', { value: 'semester', selected: props.expiresOption === 'semester' }, [
                  '本学期（120 天）',
                ]),
                el('option', { value: '30d', selected: props.expiresOption === '30d' }, ['30 天']),
                el('option', { value: 'forever', selected: props.expiresOption === 'forever' }, [
                  '长期有效',
                ]),
              ]
            ),
          ]),
          el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-primary',
              'data-action': 'submit-perm-grant',
              'data-user-id': selectedMember.userId,
              disabled: props.loading || props.selectedPermissions.length === 0,
            },
            ['分配权限']
          ),
        ]),
        el('div', {}, [
          el('div', { className: 'qn-subtitle qn-mb-sm' }, [`${selectedMember.name} 的已有权限`]),
          selectedMember.grants.length === 0
            ? el('div', { className: 'qn-muted' }, ['暂无权限记录'])
            : el(
                'div',
                {},
                selectedMember.grants.map((grant) => {
                  const st = getGrantStatus(grant);
                  const readable = grant.permissions
                    .map((p) => PERMISSION_LABELS[p] ?? p)
                    .join('、');
                  return el('div', { className: 'qn-list-row' }, [
                    el('div', {}, [
                      el('div', { className: 'qn-strong' }, [readable]),
                      el('div', { className: 'qn-muted qn-num' }, [
                        `${st.label}${grant.expiresAt ? ` · 至 ${new Date(grant.expiresAt).toLocaleDateString()}` : ' · 长期有效'}`,
                      ]),
                    ]),
                    st.active
                      ? el(
                          'button',
                          {
                            type: 'button',
                            className: 'qn-btn-danger qn-btn-sm',
                            'data-action': 'revoke-perm-grant',
                            'data-grant-id': grant.id,
                          },
                          ['回收']
                        )
                      : null,
                  ]);
                })
              ),
        ]),
      ])
    : null;

  mountChildren(container, [
    el('div', { className: 'qn-modal-backdrop', 'data-role': 'permission-modal' }, [
      el('div', { className: 'qn-modal' }, [
        el('div', { className: 'qn-panel-head' }, [
          el('h3', { className: 'qn-title' }, [`分配权限 · ${props.scopeName}`]),
          el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-ghost qn-btn-sm',
              'data-action': 'close-perm-modal',
            },
            ['关闭']
          ),
        ]),
        memberList,
        grantEditor,
      ]),
    ]),
  ]);
}
