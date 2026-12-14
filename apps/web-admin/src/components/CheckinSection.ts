import { QINGNING_UI_TOKENS, type Organization } from '@qingning/shared';
import type {
  CheckinDeviceItem,
  CheckinSessionDetail,
  CheckinSessionItem,
  CourseWithOrgs,
  LeaveRequestItem,
} from '../core/api';
import { el, mountChildren } from '../core/dom';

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

/**
 * 渲染 Web 端「考勤与设备管理」视图：
 * 包含设备登记/审核 Tab、考勤发布与逐人明细（含人工更正弹窗）以及请假审批。
 */
export function renderCheckinSection(container: HTMLElement, props: CheckinSectionProps): void {
  const subTabBtn = (key: CheckinSectionProps['subTab'], label: string) => {
    const active = props.subTab === key;
    return el(
      'button',
      {
        type: 'button',
        'data-action': 'switch-checkin-subtab',
        'data-subtab': key,
        style: active
          ? `padding: 6px 14px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer; font-size: 13px;`
          : `padding: 6px 14px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; cursor: pointer; font-size: 13px;`,
      },
      [label]
    );
  };

  let bodyNode: HTMLElement;

  if (props.subTab === 'devices') {
    bodyNode = el('div', {}, [
      el(
        'form',
        {
          'data-form': 'register-device',
          style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 16px; margin-bottom: 16px; display: grid; gap: 10px;`,
        },
        [
          el('div', { style: 'font-size: 14px; font-weight: 700;' }, ['登记随身 iBeacon 设备']),
          el('div', { style: 'display: grid; grid-template-columns: 1fr 2fr 1fr 1fr; gap: 8px;' }, [
            el('input', {
              type: 'text',
              name: 'name',
              placeholder: '设备名称（如：一教302信标）',
              required: true,
              style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
            el('input', {
              type: 'text',
              name: 'uuid',
              placeholder: 'UUID（如 FDA50693-A4E2-4FB1-AFCF-C6EB07647825）',
              required: true,
              style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
            el('input', {
              type: 'number',
              name: 'major',
              placeholder: 'Major',
              required: true,
              style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
            el('input', {
              type: 'number',
              name: 'minor',
              placeholder: 'Minor',
              required: true,
              style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
          ]),
          el('div', { style: 'display: flex; justify-content: flex-end;' }, [
            el(
              'button',
              {
                type: 'submit',
                style: `padding: 7px 16px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer;`,
              },
              ['提交设备登记']
            ),
          ]),
        ]
      ),
      props.devices.length === 0
        ? el(
            'div',
            {
              style: `padding: 24px; text-align: center; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; font-size: 13px;`,
            },
            ['暂无已登记的 iBeacon 设备，请先登记设备并等待系统管理员审核。']
          )
        : el(
            'div',
            { style: 'display: grid; gap: 10px;' },
            props.devices.map((dev) =>
              el(
                'div',
                {
                  style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px;`,
                },
                [
                  el('div', {}, [
                    el('strong', { style: `color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
                      `${dev.name} [${dev.status}]`,
                    ]),
                    el('div', { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; margin-top: 4px;` }, [
                      `UUID: ${dev.uuid} ｜ Major: ${dev.major} ｜ Minor: ${dev.minor}`,
                    ]),
                  ]),
                  el('div', { style: 'display: flex; gap: 8px;' }, [
                    dev.status === 'pending'
                      ? el(
                          'button',
                          {
                            type: 'button',
                            'data-action': 'approve-device',
                            'data-device-id': dev.id,
                            style: `padding: 6px 10px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; font-size: 12px; cursor: pointer;`,
                          },
                          ['审核通过']
                        )
                      : null,
                    dev.status !== 'disabled'
                      ? el(
                          'button',
                          {
                            type: 'button',
                            'data-action': 'disable-device',
                            'data-device-id': dev.id,
                            style: 'padding: 6px 10px; border-radius: 6px; border: 1px solid #fca5a5; background: #fef2f2; color: #b91c1c; font-size: 12px; cursor: pointer;',
                          },
                          ['停用']
                        )
                      : null,
                  ]),
                ]
              )
            )
          ),
    ]);
  } else if (props.subTab === 'leaves') {
    bodyNode =
      props.leaves.length === 0
        ? el(
            'div',
            {
              style: `padding: 24px; text-align: center; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; font-size: 13px;`,
            },
            ['暂无学生请假申请。']
          )
        : el(
            'div',
            { style: 'display: grid; gap: 10px;' },
            props.leaves.map((lv) =>
              el(
                'div',
                {
                  style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center; gap: 12px;`,
                },
                [
                  el('div', {}, [
                    el('strong', {}, [`场次 ${lv.sessionId} · 申请人 ${lv.userId} [${lv.status}]`]),
                    el('div', { style: `font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; margin-top: 4px;` }, [
                      `请假原因：${lv.reason}（证明附件 ${lv.proofFileIds.length} 个）`,
                    ]),
                  ]),
                  lv.status === 'pending'
                    ? el('div', { style: 'display: flex; gap: 8px;' }, [
                        el(
                          'button',
                          {
                            type: 'button',
                            'data-action': 'approve-leave',
                            'data-leave-id': lv.id,
                            style: `padding: 6px 10px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; font-size: 12px; cursor: pointer;`,
                          },
                          ['准假']
                        ),
                        el(
                          'button',
                          {
                            type: 'button',
                            'data-action': 'reject-leave',
                            'data-leave-id': lv.id,
                            style: 'padding: 6px 10px; border-radius: 6px; border: 1px solid #fca5a5; background: #fef2f2; color: #b91c1c; font-size: 12px; cursor: pointer;',
                          },
                          ['驳回']
                        ),
                      ])
                    : null,
                ]
              )
            )
          );
  } else {
    const approvedDevices = props.devices.filter((d) => d.status === 'approved');
    const detailPanel = props.activeDetail
      ? el(
          'div',
          {
            style: `background: #ffffff; border: 2px solid ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; border-radius: 10px; padding: 16px; margin-top: 16px;`,
          },
          [
            el('div', { style: 'font-size: 15px; font-weight: 700; margin-bottom: 8px;' }, [
              `${props.activeDetail.session.title} · 逐人明细（快照 ${props.activeDetail.counts.totalParticipants} 人）`,
            ]),
            el('div', { style: `font-size: 13px; margin-bottom: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};` }, [
              `准时：${props.activeDetail.counts.onTimeCount} ｜ 迟到：${props.activeDetail.counts.lateCount} ｜ 已准假：${props.activeDetail.counts.leaveCount} ｜ 未到：${props.activeDetail.counts.absentCount}`,
            ]),
            props.activeDetail.absentUserIds.length > 0
              ? el(
                  'div',
                  { style: 'display: grid; gap: 6px;' },
                  props.activeDetail.absentUserIds.map((uid) =>
                    el(
                      'div',
                      {
                        style: `display: flex; justify-content: space-between; align-items: center; padding: 8px 10px; border-radius: 6px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; font-size: 13px;`,
                      },
                      [
                        el('span', {}, [`未到学生：${uid}`]),
                        props.supplementTarget?.userId === uid
                          ? el(
                              'form',
                              {
                                'data-form': 'manual-supplement',
                                'data-session-id': props.activeDetail!.session.id,
                                'data-user-id': uid,
                                style: 'display: flex; gap: 6px; align-items: center;',
                              },
                              [
                                el('input', {
                                  type: 'text',
                                  name: 'reason',
                                  placeholder: '必填补签/更正原因',
                                  required: true,
                                  style: `padding: 5px 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; font-size: 12px;`,
                                }),
                                el(
                                  'button',
                                  {
                                    type: 'submit',
                                    style: `padding: 5px 10px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; font-size: 12px; cursor: pointer;`,
                                  },
                                  ['确认补签']
                                ),
                              ]
                            )
                          : el(
                              'button',
                              {
                                type: 'button',
                                'data-action': 'start-supplement',
                                'data-session-id': props.activeDetail!.session.id,
                                'data-user-id': uid,
                                style: `padding: 5px 10px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; font-size: 12px; cursor: pointer;`,
                              },
                              ['人工补签/更正']
                            ),
                      ]
                    )
                  )
                )
              : el('div', { style: 'font-size: 13px; color: #175238;' }, ['全员已到齐或已准假']),
          ]
        )
      : null;

    bodyNode = el('div', {}, [
      el(
        'form',
        {
          'data-form': 'create-checkin-session',
          style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 16px; margin-bottom: 16px; display: grid; gap: 10px;`,
        },
        [
          el('div', { style: 'font-size: 14px; font-weight: 700;' }, ['发布新考勤任务']),
          el('div', { style: 'display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px;' }, [
            el('input', {
              type: 'text',
              name: 'title',
              placeholder: '考勤事项（如：第4周课堂点名）',
              required: true,
              style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
            el('input', {
              type: 'text',
              name: 'location',
              placeholder: '地点（如：一教302）',
              required: true,
              style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px;`,
            }),
            el(
              'select',
              {
                name: 'deviceId',
                required: true,
                style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; background: #ffffff;`,
              },
              approvedDevices.length === 0
                ? [el('option', { value: '' }, ['暂无已审核可用信标'])]
                : approvedDevices.map((d) => el('option', { value: d.id }, [d.name]))
            ),
          ]),
          el('div', { style: 'display: grid; grid-template-columns: 1fr 1fr 1fr; gap: 8px;' }, [
            el(
              'select',
              {
                name: 'courseId',
                style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; background: #ffffff;`,
              },
              [
                el('option', { value: '' }, ['纯自定义组织考勤（不选课程）']),
                ...props.courses.map((c) => el('option', { value: c.id }, [`${c.name} (${c.semester})`])),
              ]
            ),
            el(
              'select',
              {
                name: 'orgId',
                style: `padding: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; background: #ffffff;`,
              },
              [
                el('option', { value: '' }, ['按所选课程全部绑定组织']),
                ...props.organizations.map((o) => el('option', { value: o.id }, [o.name])),
              ]
            ),
            el(
              'button',
              {
                type: 'submit',
                disabled: approvedDevices.length === 0,
                style: `padding: 8px 16px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.primary}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; font-weight: 600; cursor: pointer;`,
              },
              ['立即发布（10分准时/30分截止）']
            ),
          ]),
        ]
      ),
      props.sessions.length === 0
        ? el(
            'div',
            {
              style: `padding: 24px; text-align: center; border: 1px dashed ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; font-size: 13px;`,
            },
            ['暂无考勤场次，请先在「设备登记与审核」中准备可用信标，再发布考勤。']
          )
        : el(
            'div',
            { style: 'display: grid; gap: 10px;' },
            props.sessions.map((s) =>
              el(
                'div',
                {
                  style: `background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 10px; padding: 14px 16px; display: flex; justify-content: space-between; align-items: center;`,
                },
                [
                  el('div', {}, [
                    el('strong', { style: `color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
                      s.title,
                    ]),
                    el('div', { style: `font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; margin-top: 4px;` }, [
                      `地点：${s.location} ｜ 冻结快照人数：${s.participantSnapshot.length}`,
                    ]),
                  ]),
                  el(
                    'button',
                    {
                      type: 'button',
                      'data-action': 'view-checkin-detail',
                      'data-session-id': s.id,
                      style: `padding: 6px 12px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; cursor: pointer; font-size: 12px; font-weight: 600;`,
                    },
                    ['查看逐人明细']
                  ),
                ]
              )
            )
          ),
      detailPanel,
    ]);
  }

  mountChildren(container, [
    el('div', { style: 'display: flex; justify-content: space-between; align-items: center; margin-bottom: 14px; flex-wrap: wrap; gap: 10px;' }, [
      el('h2', { style: `margin: 0; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};` }, [
        '考勤、请假与 iBeacon 设备管理',
      ]),
      el('div', { style: 'display: flex; gap: 8px;' }, [
        subTabBtn('sessions', '考勤场次与明细'),
        subTabBtn('devices', '设备登记与审核'),
        subTabBtn('leaves', '请假审批'),
      ]),
    ]),
    bodyNode,
  ]);
}
