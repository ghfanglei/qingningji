import type { HandlerContext } from './adminHandlers';

export async function handleCheckinClick(
  ctx: HandlerContext,
  action: string,
  target: HTMLElement
): Promise<boolean> {
  const { api, store, refreshAll, notify, setError } = ctx;

  if (action === 'switch-checkin-subtab') {
    const sub = target.dataset.subtab as 'sessions' | 'devices' | 'leaves';
    if (sub) store.setState({ checkinSubTab: sub });
    return true;
  }

  if (action === 'review-device') {
    const deviceId = target.dataset.deviceId ?? '';
    const decision = target.dataset.decision === 'rejected' ? 'rejected' : 'approved';
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.reviewCheckinDevice({ deviceId, decision });
      await refreshAll();
      notify(decision === 'approved' ? '设备已通过' : '设备已驳回');
    } catch (err) {
      setError(err, '审核设备失败');
    }
    return true;
  }

  if (action === 'disable-device') {
    const deviceId = target.dataset.deviceId ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.disableCheckinDevice({ deviceId });
      await refreshAll();
      notify('设备已停用');
    } catch (err) {
      setError(err, '停用设备失败');
    }
    return true;
  }

  if (action === 'review-leave') {
    const leaveRequestId = target.dataset.leaveId ?? '';
    const decision = target.dataset.decision === 'rejected' ? 'rejected' : 'approved';
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.reviewLeaveRequest({ leaveRequestId, decision });
      await refreshAll();
      notify(decision === 'approved' ? '已批准请假' : '已驳回请假');
    } catch (err) {
      setError(err, '审批请假失败');
    }
    return true;
  }

  if (action === 'view-checkin-detail') {
    const sessionId = target.dataset.sessionId ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      const detail = await api.getCheckinSessionDetail(sessionId);
      store.setState({ activeCheckinDetail: detail, loading: false });
    } catch (err) {
      setError(err, '加载考勤明细失败');
    }
    return true;
  }

  if (action === 'close-checkin-detail') {
    store.setState({ activeCheckinDetail: null, supplementTarget: null });
    return true;
  }

  if (action === 'open-supplement') {
    store.setState({
      supplementTarget: {
        sessionId: target.dataset.sessionId ?? '',
        userId: target.dataset.userId ?? '',
      },
    });
    return true;
  }

  if (action === 'cancel-supplement') {
    store.setState({ supplementTarget: null });
    return true;
  }

  return false;
}

export async function handleCheckinSubmit(
  ctx: HandlerContext,
  formName: string,
  form: HTMLFormElement
): Promise<boolean> {
  const { api, store, refreshAll, notify, setError } = ctx;
  const fd = new FormData(form);

  if (formName === 'register-device') {
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.registerCheckinDevice({
        name: String(fd.get('name') ?? '').trim(),
        uuid: String(fd.get('uuid') ?? '').trim(),
        major: Number(fd.get('major')),
        minor: Number(fd.get('minor')),
      });
      form.reset();
      await refreshAll();
      notify('蓝牙设备已提交审核');
    } catch (err) {
      setError(err, '添加设备失败');
    }
    return true;
  }

  if (formName === 'create-checkin-session') {
    try {
      store.setState({ loading: true, errorMessage: null });
      const now = Date.now();
      const onTimeMin = Math.max(1, Number(fd.get('onTimeMinutes') ?? 10));
      const totalMin = Math.max(onTimeMin + 1, Number(fd.get('totalMinutes') ?? 30));
      const orgId = String(fd.get('orgId') ?? '').trim();
      await api.createCheckinSession({
        title: String(fd.get('title') ?? '').trim(),
        location: String(fd.get('location') ?? '').trim(),
        courseId: String(fd.get('courseId') ?? '').trim() || undefined,
        orgIds: orgId ? [orgId] : undefined,
        deviceId: String(fd.get('deviceId') ?? '').trim(),
        startAt: now,
        onTimeDeadline: now + onTimeMin * 60_000,
        endAt: now + totalMin * 60_000,
      });
      form.reset();
      await refreshAll();
      notify('考勤已发布');
    } catch (err) {
      setError(err, '发起考勤失败');
    }
    return true;
  }

  if (formName === 'submit-supplement') {
    const sessionId = form.dataset.sessionId ?? '';
    const targetUserId = form.dataset.userId ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.manualSupplementCheckin({
        sessionId,
        targetUserId,
        status: fd.get('status') === 'late' ? 'late' : 'on_time',
        reason: String(fd.get('reason') ?? '').trim(),
      });
      const detail = await api.getCheckinSessionDetail(sessionId);
      store.setState({ activeCheckinDetail: detail, supplementTarget: null, loading: false });
      notify('补签成功');
    } catch (err) {
      setError(err, '补签失败');
    }
    return true;
  }

  return false;
}
