import {
  PERMISSION_CODES,
  QINGNING_UI_TOKENS,
  ROLE_PRESETS,
  type PermissionGrant,
  type PermissionScopeType,
} from '@qingning/shared';
import type { ScopeMemberWithGrants } from '../core/api';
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

const ASSIGNABLE_PERMISSION_GROUPS: Array<{ group: string; items: Array<{ code: string; label: string }> }> = [
  {
    group: '平台管理',
    items: [
      { code: PERMISSION_CODES.PLATFORM_ORG_REQUEST_REVIEW, label: '审核建组申请' },
      { code: PERMISSION_CODES.PLATFORM_DEVICE_REVIEW, label: '审核考勤设备' },
      { code: PERMISSION_CODES.PLATFORM_USER_UNBIND, label: '强制解绑微信' },
      { code: PERMISSION_CODES.PLATFORM_ADMIN_MANAGE, label: '平台用户管理' },
    ],
  },
  {
    group: '组织与课程',
    items: [
      { code: PERMISSION_CODES.ORG_CREATE, label: '创建组织' },
      { code: PERMISSION_CODES.ORG_READ, label: '查看组织' },
      { code: PERMISSION_CODES.ORG_UPDATE, label: '编辑组织' },
      { code: PERMISSION_CODES.ORG_MEMBER_MANAGE, label: '管理成员' },
      { code: PERMISSION_CODES.ORG_PERMISSION_GRANT, label: '组织转授' },
      { code: PERMISSION_CODES.COURSE_CREATE, label: '创建课程' },
      { code: PERMISSION_CODES.COURSE_READ, label: '查看课程' },
      { code: PERMISSION_CODES.COURSE_UPDATE, label: '编辑课程' },
      { code: PERMISSION_CODES.COURSE_ARCHIVE, label: '归档课程' },
      { code: PERMISSION_CODES.COURSE_PERMISSION_GRANT, label: '课程转授' },
    ],
  },
  {
    group: '考勤与请假',
    items: [
      { code: PERMISSION_CODES.CHECKIN_SESSION_CREATE, label: '发起考勤' },
      { code: PERMISSION_CODES.CHECKIN_SESSION_READ, label: '查看考勤' },
      { code: PERMISSION_CODES.CHECKIN_LEAVE_REVIEW, label: '审批请假' },
      { code: PERMISSION_CODES.CHECKIN_RECORD_CORRECT, label: '考勤更正' },
    ],
  },
  {
    group: '实训、作业与统计',
    items: [
      { code: PERMISSION_CODES.TASK_CREATE, label: '发布任务' },
      { code: PERMISSION_CODES.TASK_READ, label: '查看任务' },
      { code: PERMISSION_CODES.TASK_GRADE, label: '任务评分' },
      { code: PERMISSION_CODES.TASK_RETURN, label: '退回修改' },
      { code: PERMISSION_CODES.STATS_READ, label: '查看统计' },
      { code: PERMISSION_CODES.STATS_EXPORT, label: '导出报表' },
    ],
  },
];

function getGrantStatus(grant: PermissionGrant, now = Date.now()): { label: string; active: boolean } {
  if (grant.revokedAt != null) return { label: '已回收', active: false };
  if (grant.expiresAt != null && grant.expiresAt <= now) return { label: '已过期', active: false };
  return { label: '生效中', active: true };
}

/**
 * 渲染组织/课程成员列表与「组合权限分配」弹窗。
 */
export function renderPermissionModal(container: HTMLElement, props: PermissionModalProps | null): void {
  if (!props) {
    mountChildren(container, []);
    return;
  }

  const selectedMember =
    props.members.find((m) => m.userId === props.selectedMemberId) ?? props.members[0] ?? null;

  const memberList =
    props.members.length === 0
      ? el(
          'div',
          {
            style: `padding: 20px; text-align: center; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; border-radius: 8px; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};`,
          },
          ['当前作用域下暂无成员，请先通过「名册导入」将学生加入关联组织。']
        )
      : el(
          'div',
          { style: 'display: grid; gap: 8px; max-height: 220px; overflow-y: auto; margin-bottom: 16px;' },
          props.members.map((member) => {
            const isSelected = selectedMember?.userId === member.userId;
            const activeCount = member.grants.filter((g) => getGrantStatus(g).active).length;
            return el(
              'button',
              {
                type: 'button',
                'data-action': 'select-perm-member',
                'data-user-id': member.userId,
                style: isSelected
                  ? `text-align: left; padding: 10px 12px; border-radius: 8px; border: 2px solid ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; cursor: pointer; display: flex; justify-content: space-between; align-items: center;`
                  : `text-align: left; padding: 10px 12px; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; cursor: pointer; display: flex; justify-content: space-between; align-items: center;`,
              },
              [
                el('span', {}, [
                  `${member.name}${member.studentNo ? `（${member.studentNo}）` : ''} · ${member.roleLabel ?? member.baseRole}`,
                ]),
                el('span', { style: 'font-size: 12px; color: #4A6356;' }, [
                  activeCount > 0 ? `${activeCount} 条有效授权` : '无附加权限',
                ]),
              ]
            );
          })
        );

  const selectedSet = new Set(props.selectedPermissions);

  const grantEditor = selectedMember
    ? el('div', {}, [
        el('div', { style: 'margin-bottom: 12px;' }, [
          el('div', { style: 'font-size: 13px; font-weight: 600; margin-bottom: 8px;' }, [
            `为「${selectedMember.name}」快速套用预设（勾选后仍可自由增减）：`,
          ]),
          el(
            'div',
            { style: 'display: flex; gap: 8px; flex-wrap: wrap;' },
            Object.entries(PERMISSION_PRESETS)
              .filter(([, preset]) => preset.scopeTypes.includes(props.scopeType))
              .map(([key, preset]) => {
                const isActivePreset = props.selectedPresetKey === key;
                return el(
                  'button',
                  {
                    type: 'button',
                    'data-action': 'apply-perm-preset',
                    'data-preset': key,
                    style: isActivePreset
                      ? `padding: 6px 12px; border-radius: 999px; border: 2px solid ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-size: 12px; font-weight: 700; cursor: pointer;`
                      : `padding: 6px 12px; border-radius: 999px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-size: 12px; font-weight: 600; cursor: pointer;`,
                  },
                  [preset.label]
                );
              })
          ),
        ]),
        el(
          'div',
          { style: 'display: grid; gap: 10px; margin-bottom: 14px;' },
          ASSIGNABLE_PERMISSION_GROUPS.map((grp) =>
            el(
              'div',
              {
                style: `padding: 10px 12px; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff;`,
              },
              [
                el('div', { style: 'font-size: 12px; font-weight: 700; margin-bottom: 6px;' }, [
                  grp.group,
                ]),
                el(
                  'div',
                  { style: 'display: flex; flex-wrap: wrap; gap: 10px;' },
                  grp.items.map((item) =>
                    el('label', { style: 'display: inline-flex; align-items: center; gap: 4px; font-size: 12px; cursor: pointer;' }, [
                      el('input', {
                        type: 'checkbox',
                        'data-action': 'toggle-perm-code',
                        'data-code': item.code,
                        checked: selectedSet.has(item.code),
                      }),
                      item.label,
                    ])
                  )
                ),
              ]
            )
          )
        ),
        el('div', { style: 'display: flex; gap: 10px; align-items: center; justify-content: space-between; flex-wrap: wrap; margin-bottom: 16px;' }, [
          el('label', { style: 'display: flex; align-items: center; gap: 8px; font-size: 13px;' }, [
            '有效期：',
            el(
              'select',
              {
                'data-action': 'change-perm-expiry',
                style: `padding: 6px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
              },
              [
                el('option', { value: 'semester', selected: props.expiresOption === 'semester' }, ['本学期末（120天）']),
                el('option', { value: '30d', selected: props.expiresOption === '30d' }, ['30 天内有效']),
                el('option', { value: 'forever', selected: props.expiresOption === 'forever' }, ['长期有效（需手动回收）']),
              ]
            ),
          ]),
          el(
            'button',
            {
              type: 'button',
              'data-action': 'submit-perm-grant',
              'data-user-id': selectedMember.userId,
              disabled: props.loading || props.selectedPermissions.length === 0,
              style: `padding: 8px 16px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer;`,
            },
            ['确认授予组合权限']
          ),
        ]),
        el('div', {}, [
          el('div', { style: 'font-size: 13px; font-weight: 600; margin-bottom: 8px;' }, [
            `「${selectedMember.name}」的授权记录`,
          ]),
          selectedMember.grants.length === 0
            ? el('div', { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
                '暂无权限授予记录',
              ])
            : el(
                'div',
                { style: 'display: grid; gap: 8px;' },
                selectedMember.grants.map((grant) => {
                  const st = getGrantStatus(grant);
                  return el(
                    'div',
                    {
                      style: `padding: 8px 12px; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; display: flex; justify-content: space-between; align-items: center; gap: 10px;`,
                    },
                    [
                      el('div', { style: 'font-size: 12px;' }, [
                        el('div', { style: 'font-weight: 600;' }, [
                          `[${st.label}] ${grant.permissions.join(', ')}`,
                        ]),
                        el('div', { style: `color: ${QINGNING_UI_TOKENS.colors.textSecondary}; margin-top: 2px;` }, [
                          grant.expiresAt
                            ? `到期时间：${new Date(grant.expiresAt).toLocaleDateString()}`
                            : '长期有效',
                        ]),
                      ]),
                      st.active
                        ? el(
                            'button',
                            {
                              type: 'button',
                              'data-action': 'revoke-perm-grant',
                              'data-grant-id': grant.id,
                              style: 'padding: 5px 10px; border-radius: 6px; border: 1px solid #fca5a5; background: #fef2f2; color: #b91c1c; font-size: 12px; cursor: pointer;',
                            },
                            ['一键回收']
                          )
                        : null,
                    ]
                  );
                })
              ),
        ]),
      ])
    : null;

  const backdrop = el(
    'div',
    {
      'data-role': 'permission-modal',
      style: 'position: fixed; inset: 0; background: rgba(15, 35, 24, 0.45); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 1000;',
    },
    [
      el(
        'div',
        {
          style: `background: #ffffff; border-radius: 12px; max-width: 720px; width: 100%; max-height: 90vh; overflow-y: auto; padding: 22px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border};`,
        },
        [
          el('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px;' }, [
            el('h3', { style: `margin: 0; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
              `组合权限分配 · ${props.scopeName}`,
            ]),
            el(
              'button',
              {
                type: 'button',
                'data-action': 'close-perm-modal',
                style: `padding: 5px 10px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; cursor: pointer;`,
              },
              ['关闭']
            ),
          ]),
          memberList,
          grantEditor,
        ]
      ),
    ]
  );

  mountChildren(container, [backdrop]);
}
