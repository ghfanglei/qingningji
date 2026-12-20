import type { OrgCreationRequest, Organization } from '@qingning/shared';
import { el, mountChildren } from '../core/dom';

export interface OrgSectionProps {
  organizations: Organization[];
  requests: OrgCreationRequest[];
  showCreateForm: boolean;
  loading: boolean;
}

export function renderOrgSection(container: HTMLElement, props: OrgSectionProps): void {
  const createForm = props.showCreateForm
    ? el('form', { 'data-form': 'create-org', className: 'qn-form-bar' }, [
        el('label', { className: 'qn-field qn-flex-1' }, [
          '名称',
          el('input', {
            type: 'text',
            name: 'name',
            className: 'qn-input',
            placeholder: '如 软件2601班',
            required: true,
          }),
        ]),
        el('label', { className: 'qn-field qn-field-sm' }, [
          '类别',
          el('input', {
            type: 'text',
            name: 'category',
            className: 'qn-input',
            value: '班级',
            required: true,
          }),
        ]),
        el('label', { className: 'qn-field qn-field-sm' }, [
          '群号',
          el('input', {
            type: 'text',
            name: 'qqGroupId',
            className: 'qn-input qn-num',
            placeholder: '选填',
          }),
        ]),
        el('button', { type: 'submit', className: 'qn-btn-primary', disabled: props.loading }, [
          '创建',
        ]),
      ])
    : null;

  const orgRows =
    props.organizations.length === 0
      ? [el('div', { className: 'qn-empty' }, ['暂无班级或组织'])]
      : props.organizations.map((org) =>
          el('div', { className: 'qn-list-row', 'data-org-id': org.id }, [
            el('div', {}, [
              el('div', { className: 'qn-row' }, [
                el('strong', { className: 'qn-strong' }, [org.name]),
                el('span', { className: 'qn-badge' }, [org.category]),
                org.status === 'archived'
                  ? el('span', { className: 'qn-muted' }, ['已归档'])
                  : null,
              ]),
              org.qqGroupId
                ? el('div', { className: 'qn-muted qn-num' }, [`群号 ${org.qqGroupId}`])
                : null,
            ]),
            el('div', { className: 'qn-row' }, [
              el(
                'button',
                {
                  type: 'button',
                  className: 'qn-btn-ghost qn-btn-sm',
                  'data-action': 'open-perm-modal',
                  'data-scope-type': 'organization',
                  'data-scope-id': org.id,
                  'data-scope-name': org.name,
                },
                ['分配权限']
              ),
              org.status === 'active'
                ? el(
                    'button',
                    {
                      type: 'button',
                      className: 'qn-btn-ghost qn-btn-sm',
                      'data-action': 'archive-org',
                      'data-org-id': org.id,
                    },
                    ['归档']
                  )
                : null,
            ]),
          ])
        );

  const pendingReqs = props.requests.filter((r) => r.status === 'pending');

  mountChildren(container, [
    el('section', { className: 'qn-panel' }, [
      el('div', { className: 'qn-panel-head' }, [
        el('h2', { className: 'qn-subtitle' }, ['班级与组织']),
        el(
          'button',
          {
            type: 'button',
            className: 'qn-btn-primary qn-btn-sm',
            'data-action': 'toggle-create-org',
          },
          [props.showCreateForm ? '收起' : '新建班级']
        ),
      ]),
      createForm,
      ...orgRows,
    ]),
    pendingReqs.length > 0
      ? el('section', { className: 'qn-panel' }, [
          el('div', { className: 'qn-panel-head' }, [
            el('h3', { className: 'qn-subtitle' }, ['待审核建班申请']),
          ]),
          ...pendingReqs.map((req) =>
            el('div', { className: 'qn-list-row' }, [
              el('div', {}, [
                el('div', { className: 'qn-strong' }, [`${req.orgName} · ${req.category}`]),
                el('div', { className: 'qn-muted' }, [req.reason]),
              ]),
              el('div', { className: 'qn-row' }, [
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'qn-btn-accent qn-btn-sm',
                    'data-action': 'review-org-request',
                    'data-request-id': req.id,
                    'data-decision': 'approved',
                  },
                  ['通过']
                ),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'qn-btn-danger qn-btn-sm',
                    'data-action': 'review-org-request',
                    'data-request-id': req.id,
                    'data-decision': 'rejected',
                  },
                  ['驳回']
                ),
              ]),
            ])
          ),
        ])
      : null,
  ]);
}
