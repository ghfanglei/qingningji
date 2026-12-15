import {
  QINGNING_UI_TOKENS,
  ROLE_PRESETS,
  type Organization,
  type RolePresetKey,
  type SessionProfile,
} from '@qingning/shared';
import type { CourseWithOrgs } from '../core/api';
import { el, mountChildren } from '../core/dom';

export interface StudentWorkspaceProps {
  profile: SessionProfile;
  organizations: Organization[];
  courses: CourseWithOrgs[];
}

export function renderStudentWorkspaceSection(
  container: HTMLElement,
  props: StudentWorkspaceProps
): void {
  const { profile } = props;

  const grantCards =
    profile.scopedGrants.length === 0
      ? [
          el(
            'div',
            { style: `font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` },
            ['当前暂无额外管理授权；如需协助管理班级考勤、作业或社团，请联系教师或管理员授权。']
          ),
        ]
      : profile.scopedGrants.map((grant) => {
          const presetLabel =
            grant.presetKey && grant.presetKey in ROLE_PRESETS
              ? ROLE_PRESETS[grant.presetKey as RolePresetKey].label
              : '自定义授权';
          return el(
            'div',
            {
              style: `padding: 12px 14px; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground};`,
            },
            [
              el('div', { style: 'font-size: 14px; font-weight: 600;' }, [
                `${presetLabel} · ${grant.scopeName ?? `${grant.scopeType}:${grant.scopeId}`}`,
              ]),
              el('div', { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; margin-top: 4px;` }, [
                `权限：${grant.permissions.join(', ')}${grant.expiresAt ? ` ｜ 到期：${new Date(grant.expiresAt).toLocaleDateString()}` : ''}`,
              ]),
            ]
          );
        });

  const quickEntries: Array<{ tab: string; label: string; cap: string }> = [
    { tab: 'checkin', label: '进入考勤管理', cap: 'checkin:manage' },
    { tab: 'training', label: '进入实训管理', cap: 'task:manage' },
    { tab: 'homework', label: '进入作业管理', cap: 'task:manage' },
    { tab: 'org-course', label: '进入组织/课程管理', cap: 'org:manage' },
  ].filter((item) => profile.capabilities.includes(item.cap));

  mountChildren(container, [
    el(
      'section',
      {
        style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 12px; padding: 20px; margin-bottom: 18px;`,
      },
      [
        el('div', { style: 'display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;' }, [
          el('div', {}, [
            el('h2', { style: `margin: 0 0 6px; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
              `欢迎，${profile.user.name || profile.user.accountNo || '同学'}`,
            ]),
            el('div', { style: `font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
              `学号/账号：${profile.user.accountNo ?? profile.user.studentNo ?? '-'} ｜ 所属组织 ${props.organizations.length} 个 ｜ 关联课程 ${props.courses.length} 门`,
            ]),
          ]),
          el(
            'button',
            {
              type: 'button',
              'data-action': 'open-change-password',
              style: `padding: 7px 14px; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-size: 13px; cursor: pointer;`,
            },
            ['修改密码']
          ),
        ]),
        quickEntries.length > 0
          ? el(
              'div',
              { style: 'display: flex; gap: 8px; flex-wrap: wrap; margin-top: 14px;' },
              quickEntries.map((entry) =>
                el(
                  'button',
                  {
                    type: 'button',
                    'data-action': 'switch-tab',
                    'data-tab': entry.tab,
                    style: `padding: 8px 14px; border-radius: 8px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; font-size: 13px; cursor: pointer;`,
                  },
                  [entry.label]
                )
              )
            )
          : null,
      ]
    ),
    el(
      'section',
      {
        style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 12px; padding: 20px;`,
      },
      [
        el('h3', { style: `margin: 0 0 12px; font-size: 16px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
          '我的受托管理权限（Scoped Grants）',
        ]),
        el('div', { style: 'display: grid; gap: 8px;' }, grantCards),
      ]
    ),
  ]);
}
