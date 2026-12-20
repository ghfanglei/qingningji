import type { CheckinDeviceItem, LeaveRequestItem } from '../core/api';
import { formatDeviceStatusLabel, formatLeaveStatusLabel } from '../core/copy';
import { el } from '../core/dom';

export function renderCheckinDevicesTab(
  devices: CheckinDeviceItem[],
  loading: boolean
): HTMLElement {
  return el('div', { className: 'qn-stack' }, [
    el('form', { 'data-form': 'register-device', className: 'qn-form-bar' }, [
      el('label', { className: 'qn-field qn-flex-1' }, [
        '设备名称',
        el('input', {
          type: 'text',
          name: 'name',
          className: 'qn-input',
          placeholder: '如 301教室设备',
          required: true,
        }),
      ]),
      el('label', { className: 'qn-field qn-flex-2' }, [
        '设备编号',
        el('input', {
          type: 'text',
          name: 'uuid',
          className: 'qn-input qn-num',
          placeholder: '蓝牙设备 UUID',
          required: true,
        }),
      ]),
      el('label', { className: 'qn-field qn-field-xs' }, [
        '主码',
        el('input', {
          type: 'number',
          name: 'major',
          className: 'qn-input qn-num',
          placeholder: '100',
          required: true,
        }),
      ]),
      el('label', { className: 'qn-field qn-field-xs' }, [
        '副码',
        el('input', {
          type: 'number',
          name: 'minor',
          className: 'qn-input qn-num',
          placeholder: '1',
          required: true,
        }),
      ]),
      el('button', { type: 'submit', className: 'qn-btn-primary', disabled: loading }, [
        '添加设备',
      ]),
    ]),
    devices.length === 0
      ? el('div', { className: 'qn-empty' }, ['暂无蓝牙设备'])
      : el(
          'div',
          {},
          devices.map((dev) =>
            el('div', { className: 'qn-list-row' }, [
              el('div', {}, [
                el('div', { className: 'qn-strong' }, [dev.name]),
                el('div', { className: 'qn-muted qn-num' }, [
                  `${dev.uuid} · ${dev.major}/${dev.minor}`,
                ]),
              ]),
              el('div', { className: 'qn-row' }, [
                el(
                  'span',
                  {
                    className: `qn-status-dot${
                      dev.status === 'approved'
                        ? ' is-success'
                        : dev.status === 'pending'
                          ? ' is-warning'
                          : ' is-danger'
                    }`,
                  },
                  [formatDeviceStatusLabel(dev.status)]
                ),
                dev.status === 'pending'
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'qn-btn-accent qn-btn-sm',
                        'data-action': 'review-device',
                        'data-device-id': dev.id,
                        'data-decision': 'approved',
                      },
                      ['通过']
                    )
                  : null,
                dev.status === 'pending'
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'qn-btn-danger qn-btn-sm',
                        'data-action': 'review-device',
                        'data-device-id': dev.id,
                        'data-decision': 'rejected',
                      },
                      ['驳回']
                    )
                  : null,
                dev.status === 'approved'
                  ? el(
                      'button',
                      {
                        type: 'button',
                        className: 'qn-btn-ghost qn-btn-sm',
                        'data-action': 'disable-device',
                        'data-device-id': dev.id,
                      },
                      ['停用']
                    )
                  : null,
              ]),
            ])
          )
        ),
  ]);
}

export function renderCheckinLeavesTab(leaves: LeaveRequestItem[]): HTMLElement {
  if (leaves.length === 0) {
    return el('div', { className: 'qn-empty' }, ['暂无请假申请']);
  }
  return el(
    'div',
    {},
    leaves.map((lv) =>
      el('div', { className: 'qn-list-row' }, [
        el('div', {}, [
          el('div', { className: 'qn-strong' }, [lv.reason]),
          el('div', { className: 'qn-muted qn-num' }, [
            `申请人 ${lv.userId} · ${new Date(lv.createdAt).toLocaleString()}`,
          ]),
        ]),
        el('div', { className: 'qn-row' }, [
          el(
            'span',
            {
              className: `qn-status-dot${
                lv.status === 'approved'
                  ? ' is-success'
                  : lv.status === 'pending'
                    ? ' is-warning'
                    : ' is-danger'
              }`,
            },
            [formatLeaveStatusLabel(lv.status)]
          ),
          lv.status === 'pending'
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'qn-btn-accent qn-btn-sm',
                  'data-action': 'review-leave',
                  'data-leave-id': lv.id,
                  'data-decision': 'approved',
                },
                ['批准']
              )
            : null,
          lv.status === 'pending'
            ? el(
                'button',
                {
                  type: 'button',
                  className: 'qn-btn-danger qn-btn-sm',
                  'data-action': 'review-leave',
                  'data-leave-id': lv.id,
                  'data-decision': 'rejected',
                },
                ['驳回']
              )
            : null,
        ]),
      ])
    )
  );
}
