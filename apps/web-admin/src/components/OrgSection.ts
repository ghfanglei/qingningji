import {
  QINGNING_UI_TOKENS,
  type OrgCreationRequest,
  type Organization,
} from '@qingning/shared';
import { el, mountChildren } from '../core/dom';

export interface OrgSectionProps {
  organizations: Organization[];
  requests: OrgCreationRequest[];
  showCreateForm: boolean;
  loading: boolean;
}

function renderEmptyBox(title: string, hint: string): HTMLElement {
  return el(
    'div',
    {
      'data-role': 'empty-state',
      style: `padding: 24px; text-align: center; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.textSecondary};`,
    },
    [
      el('div', { style: 'font-size: 14px; font-weight: 600; margin-bottom: 6px;' }, [title]),
      el('div', { style: 'font-size: 13px;' }, [hint]),
    ]
  );
}

function renderOrgCard(org: Organization): HTMLElement {
  const isArchived = org.status === 'archived';
  return el(
    'article',
    {
      'data-org-id': org.id,
      style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: flex-start; gap: 12px;`,
    },
    [
      el('div', { style: 'flex: 1;' }, [
        el('div', { style: 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap;' }, [
          el('strong', { style: `font-size: 15px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
            org.name,
          ]),
          el(
            'span',
            {
              style: `font-size: 12px; padding: 2px 8px; border-radius: 999px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; border: 1px solid ${QINGNING_UI_TOKENS.colors.border};`,
            },
            [org.category]
          ),
          isArchived
            ? el(
                'span',
                {
                  style: 'font-size: 12px; padding: 2px 8px; border-radius: 999px; background: #f3f4f6; color: #6b7280;',
                },
                ['已归档']
              )
            : null,
        ]),
        org.description
          ? el('p', { style: `margin: 6px 0 0; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
              org.description,
            ])
          : null,
        el(
          'div',
          { style: `margin-top: 6px; font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` },
          [org.qqGroupId ? `QQ群号：${org.qqGroupId}` : 'QQ群号：未绑定（预留）']
        ),
      ]),
      el('div', { style: 'display: flex; gap: 8px;' }, [
        el(
          'button',
          {
            type: 'button',
            'data-action': 'open-perm-modal',
            'data-scope-type': 'organization',
            'data-scope-id': org.id,
            'data-scope-name': org.name,
            style: `padding: 6px 10px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; cursor: pointer; font-size: 12px; font-weight: 600;`,
          },
          ['成员与权限']
        ),
        el(
          'button',
          {
            type: 'button',
            'data-action': 'toggle-org-status',
            'data-org-id': org.id,
            'data-next-status': isArchived ? 'active' : 'archived',
            style: `padding: 6px 10px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; cursor: pointer; font-size: 12px;`,
          },
          [isArchived ? '恢复启用' : '归档']
        ),
      ]),
    ]
  );
}

function renderRequestCard(req: OrgCreationRequest): HTMLElement {
  const isPending = req.status === 'pending';
  const statusLabel =
    req.status === 'approved' ? '已通过' : req.status === 'rejected' ? '已驳回' : '待审批';

  return el(
    'article',
    {
      'data-request-id': req.id,
      style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px;`,
    },
    [
      el('div', { style: 'flex: 1;' }, [
        el('div', { style: 'display: flex; align-items: center; gap: 8px; flex-wrap: wrap;' }, [
          el('strong', { style: 'font-size: 14px;' }, [req.orgName]),
          el(
            'span',
            {
              style: `font-size: 12px; padding: 2px 8px; border-radius: 999px; background: ${QINGNING_UI_TOKENS.colors.lightBackground};`,
            },
            [req.category]
          ),
          el('span', { style: 'font-size: 12px; font-weight: 600;' }, [statusLabel]),
        ]),
        el('div', { style: `margin-top: 4px; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
          `申请人：${req.applicantId} ｜ 申请理由：${req.reason}`,
        ]),
      ]),
      isPending
        ? el('div', { style: 'display: flex; gap: 8px;' }, [
            el(
              'button',
              {
                type: 'button',
                'data-action': 'approve-org-request',
                'data-request-id': req.id,
                style: `padding: 6px 12px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer; font-size: 12px;`,
              },
              ['通过并建组']
            ),
            el(
              'button',
              {
                type: 'button',
                'data-action': 'reject-org-request',
                'data-request-id': req.id,
                style: 'padding: 6px 12px; border-radius: 6px; border: 1px solid #fca5a5; background: #fef2f2; color: #b91c1c; cursor: pointer; font-size: 12px;',
              },
              ['驳回']
            ),
          ])
        : null,
    ]
  );
}

/**
 * 渲染「自定义组织与社团审批」区域。
 */
export function renderOrgSection(container: HTMLElement, props: OrgSectionProps): void {
  const createForm = props.showCreateForm
    ? el(
        'form',
        {
          'data-form': 'create-org',
          style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 16px; margin-bottom: 16px; display: grid; gap: 10px;`,
        },
        [
          el('div', { style: 'display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 10px;' }, [
            el('input', {
              type: 'text',
              name: 'name',
              placeholder: '组织名称（如：计科2601班 / 青柠开源社）',
              required: true,
              style: `padding: 8px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
            el('input', {
              type: 'text',
              name: 'category',
              placeholder: '分类标签（如：教学班级 / 学生社团）',
              required: true,
              style: `padding: 8px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
            el('input', {
              type: 'text',
              name: 'qqGroupId',
              placeholder: '预留 QQ 群号（选填）',
              style: `padding: 8px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
          ]),
          el('input', {
            type: 'text',
            name: 'description',
            placeholder: '组织简介（选填）',
            style: `padding: 8px 10px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
          }),
          el('div', { style: 'display: flex; justify-content: flex-end; gap: 8px;' }, [
            el(
              'button',
              {
                type: 'button',
                'data-action': 'toggle-create-org',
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
              ['保存组织']
            ),
          ]),
        ]
      )
    : null;

  const orgListNode =
    props.organizations.length === 0
      ? renderEmptyBox(
          '暂无自定义组织',
          '教师或管理员可点击右上角「新建组织」自由创建班级、实验组或兴趣社团。'
        )
      : el(
          'div',
          { style: 'display: grid; gap: 10px;' },
          props.organizations.map((org) => renderOrgCard(org))
        );

  const requestListNode =
    props.requests.length === 0
      ? renderEmptyBox(
          '暂无社团创建申请',
          '学生在小程序端提交自定义社团创建申请后，将在此处展示等待管理员审批。'
        )
      : el(
          'div',
          { style: 'display: grid; gap: 10px;' },
          props.requests.map((req) => renderRequestCard(req))
        );

  mountChildren(container, [
    el(
      'div',
      { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px;' },
      [
        el('div', {}, [
          el('h2', { style: `margin: 0; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
            '自定义组织与社团审批',
          ]),
          el('p', { style: `margin: 4px 0 0; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
            '支持自由命名与分类标签；社团申请审批通过后自动建组并设置申请人为主负责人。',
          ]),
        ]),
        el(
          'button',
          {
            type: 'button',
            'data-action': 'toggle-create-org',
            disabled: props.loading,
            style: `padding: 8px 14px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer;`,
          },
          [props.showCreateForm ? '收起表单' : '+ 新建组织']
        ),
      ]
    ),
    createForm,
    orgListNode,
    el('h3', { style: `margin: 22px 0 10px; font-size: 15px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
      '社团创建申请审批队列',
    ]),
    requestListNode,
  ]);
}
