import {
  QINGNING_UI_TOKENS,
  type AuditLog,
  type SafeUser,
} from '@qingning/shared';
import { el, mountChildren } from '../core/dom';

export interface AdminOverviewProps {
  users: SafeUser[];
  auditLogs: AuditLog[];
  loading: boolean;
}

export function renderAdminOverviewSection(
  container: HTMLElement,
  props: AdminOverviewProps
): void {
  const userRows =
    props.users.length === 0
      ? [
          el(
            'div',
            { style: `font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` },
            ['暂无用户数据']
          ),
        ]
      : props.users.slice(0, 50).map((u) => {
          const boundWechat = Boolean(u.wechatOpenId || u.miniProgramOpenId || u.wechatUnionId || u.unionId);
          return el(
            'div',
            {
              style: `padding: 10px 12px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 8px; display: flex; justify-content: space-between; align-items: center; gap: 12px; flex-wrap: wrap;`,
            },
            [
              el('div', { style: 'font-size: 13px;' }, [
                el('div', { style: 'font-weight: 600;' }, [
                  `${u.name || '未命名'} · 账号：${u.accountNo ?? u.studentNo ?? u.id} · 角色：${u.baseRole}`,
                ]),
                el(
                  'div',
                  { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; margin-top: 2px;` },
                  [
                    `状态：${u.status} ｜ 微信绑定：${boundWechat ? '已绑定' : '未绑定'} ｜ 待改密：${u.mustChangePassword ? '是' : '否'}`,
                  ]
                ),
              ]),
              el('div', { style: 'display: flex; gap: 8px;' }, [
                el(
                  'button',
                  {
                    type: 'button',
                    'data-action': 'admin-reset-password',
                    'data-user-id': u.id,
                    disabled: props.loading,
                    style: `padding: 5px 10px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-size: 12px; cursor: pointer;`,
                  },
                  ['重置密码']
                ),
                boundWechat
                  ? el(
                      'button',
                      {
                        type: 'button',
                        'data-action': 'admin-unbind-wechat',
                        'data-user-id': u.id,
                        disabled: props.loading,
                        style: 'padding: 5px 10px; border-radius: 6px; border: 1px solid #fca5a5; background: #fef2f2; color: #b91c1c; font-size: 12px; cursor: pointer;',
                      },
                      ['强解绑微信']
                    )
                  : null,
              ]),
            ]
          );
        });

  const logRows =
    props.auditLogs.length === 0
      ? [
          el(
            'div',
            { style: `font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` },
            ['暂无审计日志']
          ),
        ]
      : props.auditLogs.slice(0, 30).map((log) =>
          el(
            'div',
            {
              style: `padding: 8px 12px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 8px; font-size: 12px; background: ${QINGNING_UI_TOKENS.colors.lightBackground};`,
            },
            [
              el('div', { style: 'font-weight: 600;' }, [
                `[${new Date(log.createdAt).toLocaleString()}] ${log.action} · 操作人 ${log.actorId}`,
              ]),
              el('div', { style: `color: ${QINGNING_UI_TOKENS.colors.textSecondary}; margin-top: 2px;` }, [
                `作用域：${log.scopeType}:${log.scopeId}${log.targetId ? ` · 目标：${log.targetId}` : ''}${log.reason ? ` · 原因：${log.reason}` : ''}`,
              ]),
            ]
          )
        );

  mountChildren(container, [
    el(
      'section',
      {
        style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 12px; padding: 20px; margin-bottom: 18px;`,
      },
      [
        el('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 10px;' }, [
          el('h2', { style: `margin: 0; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
            '系统管理与用户账号',
          ]),
          el(
            'button',
            {
              type: 'button',
              'data-action': 'open-perm-modal',
              'data-scope-type': 'platform',
              'data-scope-id': 'platform',
              'data-scope-name': '全平台',
              style: `padding: 7px 14px; border-radius: 8px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; font-size: 13px; cursor: pointer;`,
            },
            ['平台级权限分配（教务管理员等）']
          ),
        ]),
        el('div', { style: 'display: grid; gap: 8px;' }, userRows),
      ]
    ),
    el(
      'section',
      {
        style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 12px; padding: 20px;`,
      },
      [
        el('h3', { style: `margin: 0 0 12px; font-size: 16px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
          '安全与权限审计日志',
        ]),
        el('div', { style: 'display: grid; gap: 8px;' }, logRows),
      ]
    ),
  ]);
}
