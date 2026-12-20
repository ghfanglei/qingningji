import type { Organization } from '@qingning/shared';
import type {
  CheckinDeviceItem,
  CheckinSessionDetail,
  CheckinSessionItem,
  CourseWithOrgs,
  LeaveRequestItem,
} from '../core/api';
import { el, mountChildren } from '../core/dom';
import { renderCheckinDevicesTab, renderCheckinLeavesTab } from './CheckinDevicesLeaves';

export interface CheckinSectionProps {
  subTab: 'sessions' | 'devices' | 'leaves';
  devices: CheckinDeviceItem[];
  sessions: CheckinSessionItem[];
  activeDetail: CheckinSessionDetail | null;
  leaves: LeaveRequestItem[];
  courses: CourseWithOrgs[];
  organizations: Organization[];
  supplementTarget: { sessionId: string; userId: string } | null;
  loading: boolean;
}

export function renderCheckinSection(container: HTMLElement, props: CheckinSectionProps): void {
  const approvedDevices = props.devices.filter((d) => d.status === 'approved');

  const subTabs = el('div', { className: 'qn-segmented' }, [
    ...(
      [
        ['sessions', '考勤记录'],
        ['devices', '蓝牙设备'],
        ['leaves', '请假审批'],
      ] as const
    ).map(([key, label]) =>
      el(
        'button',
        {
          type: 'button',
          className: `qn-segmented-item${props.subTab === key ? ' is-active' : ''}`,
          'data-action': 'switch-checkin-subtab',
          'data-subtab': key,
        },
        [label]
      )
    ),
  ]);

  let bodyNode: HTMLElement;
  if (props.subTab === 'devices') {
    bodyNode = renderCheckinDevicesTab(props.devices, props.loading);
  } else if (props.subTab === 'leaves') {
    bodyNode = renderCheckinLeavesTab(props.leaves);
  } else {
    const publishForm = el('form', { 'data-form': 'create-checkin-session', className: 'qn-form-bar' }, [
      el('label', { className: 'qn-field qn-flex-1' }, [
        '考勤标题',
        el('input', {
          type: 'text',
          name: 'title',
          className: 'qn-input',
          placeholder: '如 第 3 周课堂考勤',
          required: true,
        }),
      ]),
      el('label', { className: 'qn-field qn-flex-1' }, [
        '地点',
        el('input', {
          type: 'text',
          name: 'location',
          className: 'qn-input',
          placeholder: '如 教学楼 301',
          required: true,
        }),
      ]),
      el('label', { className: 'qn-field qn-field-sm' }, [
        '关联课程',
        el('select', { name: 'courseId', className: 'qn-select' }, [
          el('option', { value: '' }, ['不限课程']),
          ...props.courses
            .filter((c) => c.status === 'active')
            .map((c) => el('option', { value: c.id }, [c.name])),
        ]),
      ]),
      el('label', { className: 'qn-field qn-field-sm' }, [
        '关联班级',
        el('select', { name: 'orgId', className: 'qn-select' }, [
          el('option', { value: '' }, ['不限班级']),
          ...props.organizations
            .filter((o) => o.status === 'active')
            .map((o) => el('option', { value: o.id }, [o.name])),
        ]),
      ]),
      el('label', { className: 'qn-field qn-field-sm' }, [
        '蓝牙设备',
        el('select', { name: 'deviceId', className: 'qn-select', required: true }, [
          ...(approvedDevices.length === 0
            ? [el('option', { value: '' }, ['暂无信号正常设备'])]
            : approvedDevices.map((d) => el('option', { value: d.id }, [d.name]))),
        ]),
      ]),
      el('label', { className: 'qn-field qn-field-xs' }, [
        '准时(分)',
        el('input', {
          type: 'number',
          name: 'onTimeMinutes',
          className: 'qn-input qn-num',
          value: '10',
          min: '1',
        }),
      ]),
      el('label', { className: 'qn-field qn-field-xs' }, [
        '总时长(分)',
        el('input', {
          type: 'number',
          name: 'totalMinutes',
          className: 'qn-input qn-num',
          value: '30',
          min: '2',
        }),
      ]),
      el(
        'button',
        {
          type: 'submit',
          className: 'qn-btn-primary',
          disabled: props.loading || approvedDevices.length === 0,
        },
        ['发起考勤']
      ),
    ]);

    const detailNode = props.activeDetail
      ? el('div', { className: 'qn-subbox' }, [
          el('div', { className: 'qn-panel-head' }, [
            el('div', {}, [
              el('h3', { className: 'qn-subtitle' }, [props.activeDetail.session.title]),
              el('div', { className: 'qn-muted qn-num' }, [
                `应到 ${props.activeDetail.counts.totalParticipants} · 准时 ${props.activeDetail.counts.onTimeCount} · 迟到 ${props.activeDetail.counts.lateCount} · 请假 ${props.activeDetail.counts.leaveCount} · 缺勤 ${props.activeDetail.counts.absentCount}`,
              ]),
            ]),
            el(
              'button',
              {
                type: 'button',
                className: 'qn-btn-ghost qn-btn-sm',
                'data-action': 'close-checkin-detail',
              },
              ['收起']
            ),
          ]),
          props.activeDetail.absentUserIds.length === 0
            ? el('div', { className: 'qn-muted' }, ['当前无缺勤成员'])
            : el(
                'div',
                {},
                props.activeDetail.absentUserIds.map((uid) => {
                  const isSup =
                    props.supplementTarget?.sessionId === props.activeDetail?.session.id &&
                    props.supplementTarget?.userId === uid;
                  return el('div', { className: 'qn-list-row' }, [
                    el('span', { className: 'qn-num' }, [`缺勤成员 · ${uid}`]),
                    isSup
                      ? el(
                          'form',
                          {
                            'data-form': 'submit-supplement',
                            'data-session-id': props.activeDetail!.session.id,
                            'data-user-id': uid,
                            className: 'qn-row',
                          },
                          [
                            el('select', { name: 'status', className: 'qn-select qn-select-auto' }, [
                              el('option', { value: 'on_time' }, ['准时']),
                              el('option', { value: 'late' }, ['迟到']),
                            ]),
                            el('input', {
                              type: 'text',
                              name: 'reason',
                              className: 'qn-input qn-input-sm',
                              placeholder: '补签说明',
                              required: true,
                            }),
                            el('button', { type: 'submit', className: 'qn-btn-primary qn-btn-sm' }, [
                              '确认补签',
                            ]),
                            el(
                              'button',
                              {
                                type: 'button',
                                className: 'qn-btn-ghost qn-btn-sm',
                                'data-action': 'cancel-supplement',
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
                            'data-action': 'open-supplement',
                            'data-session-id': props.activeDetail!.session.id,
                            'data-user-id': uid,
                          },
                          ['补签']
                        ),
                  ]);
                })
              ),
        ])
      : null;

    bodyNode = el('div', { className: 'qn-stack' }, [
      publishForm,
      detailNode,
      props.sessions.length === 0
        ? el('div', { className: 'qn-empty' }, ['暂无考勤记录'])
        : el(
            'div',
            {},
            props.sessions.map((s) =>
              el('div', { className: 'qn-list-row' }, [
                el('div', {}, [
                  el('div', { className: 'qn-strong' }, [`${s.title} · ${s.location}`]),
                  el('div', { className: 'qn-muted qn-num' }, [
                    `${new Date(s.startAt).toLocaleString()} · 应到 ${s.participantSnapshot.length} 人`,
                  ]),
                ]),
                el(
                  'button',
                  {
                    type: 'button',
                    className: 'qn-btn-ghost qn-btn-sm',
                    'data-action': 'view-checkin-detail',
                    'data-session-id': s.id,
                  },
                  ['查看']
                ),
              ])
            )
          ),
    ]);
  }

  mountChildren(container, [
    el('section', { className: 'qn-panel' }, [
      el('div', { className: 'qn-panel-head' }, [
        el('h2', { className: 'qn-title' }, ['考勤']),
        subTabs,
      ]),
      bodyNode,
    ]),
  ]);
}
