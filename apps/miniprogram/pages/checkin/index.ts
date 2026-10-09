import { callCommand, uploadCloudFile } from '../../services/cloud';
import { formatLocalDateTime } from '../../services/date-time';

type Device = { name?: string; uuid: string; major: number; minor: number } | null;
type Leave = { status: 'pending' | 'approved' | 'rejected' | 'withdrawn'; reviewNote?: string; submittedAt: string } | null;
type Item = { id: string; memberProfileId: string; name: string; location?: string; instructions?: string; startsAt: string; onTimeUntil: string; closesAt: string; device: Device; record: { status: string; checkedAt: string } | null; leave: Leave; statusText?: string; statusTone?: string; canCheckin?: boolean; canLeave?: boolean; leaveNote?: string; startText?: string; closeText?: string; onTimeText?: string; checkedText?: string };
const resultFrom = <T>(response: unknown): T => (response as { result?: T })?.result ?? response as T;
const scanError = (error: unknown) => {
  const message = String((error as { errMsg?: string })?.errMsg ?? error ?? '');
  if (/11001|bluetooth/i.test(message)) return '请打开手机蓝牙后重试。';
  if (/11002|location/i.test(message)) return '请打开手机定位服务后重试。';
  if (/11000|unsupport/i.test(message)) return '当前手机暂不支持 iBeacon 签到。';
  return '现场设备暂时无法检测，请稍后重试。';
};

Page({
  pageVisible: false,
  refreshTimer: null as ReturnType<typeof setTimeout> | null,
  scanHandler: null as ((result: { beacons: WechatMiniprogram.BeaconInfo[] }) => void) | null,
  scanTimer: null as ReturnType<typeof setTimeout> | null,
  scanVersion: 0,
  data: { items: [] as Item[], loading: true, error: '', success: '', scanningId: '', submittingId: '', contentTop: 68,
    leaveSessionId: '', leaveReason: '', leaveImagePath: '', leaveError: '', leaveSubmitting: false },
  onLoad() {
    const menu = wx.getMenuButtonBoundingClientRect();
    this.setData({ contentTop: Math.max(68, menu.bottom + 16) });
  },
  onShow() { this.pageVisible = true; void this.load(); },
  onHide() { this.pageVisible = false; this.stopRefresh(); this.stopScan(); },
  onUnload() { this.pageVisible = false; this.stopRefresh(); this.stopScan(); },
  stopRefresh() { if (this.refreshTimer) clearTimeout(this.refreshTimer); this.refreshTimer = null; },
  scheduleRefresh() {
    this.stopRefresh();
    if (!this.pageVisible) return;
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = null;
      if (this.data.scanningId || this.data.submittingId) this.scheduleRefresh();
      else void this.load();
    }, 30000);
  },
  async load() {
    this.setData({ loading: true, error: '' });
    try {
      const response = await callCommand('identity', { command: 'checkin.mine' });
      const current = Date.now();
      const items = resultFrom<Item[]>(response).map((item) => {
        const ready = current >= Date.parse(item.startsAt) && current <= Date.parse(item.closesAt);
        const leaveStatus = item.leave?.status;
        const statusText = item.record ? item.record.status === 'on_time' ? '已准时签到' : '已迟到签到' : leaveStatus === 'approved' ? '已请假' : leaveStatus === 'pending' ? '请假待审核' : current < Date.parse(item.startsAt) ? '未开始' : current > Date.parse(item.closesAt) ? '已结束' : item.device ? '可签到' : '设备暂不可用';
        const statusTone = item.record ? item.record.status === 'on_time' ? 'complete' : 'late' : leaveStatus === 'approved' ? 'complete' : leaveStatus === 'pending' ? 'upcoming' : current < Date.parse(item.startsAt) ? 'upcoming' : current > Date.parse(item.closesAt) ? 'closed' : item.device ? 'ready' : 'unavailable';
        const canCheckin = !item.record && leaveStatus !== 'approved' && ready && Boolean(item.device);
        const leaveNote = leaveStatus === 'pending' ? current > Date.parse(item.closesAt)
          ? '请假申请已提交。签到已结束，请等待管理员审核。'
          : canCheckin ? '请假申请已提交，等待管理员审核。签到开放期间仍可现场签到。'
            : '请假申请已提交，等待管理员审核。' : '';
        return { ...item, statusText, statusTone, canCheckin, leaveNote, canLeave: !item.record && !['pending', 'approved'].includes(leaveStatus ?? ''), startText: formatLocalDateTime(item.startsAt), closeText: formatLocalDateTime(item.closesAt), onTimeText: formatLocalDateTime(item.onTimeUntil), checkedText: item.record ? formatLocalDateTime(item.record.checkedAt, { seconds: true }) : '' };
      }).sort((left, right) => Number(Boolean(right.canCheckin)) - Number(Boolean(left.canCheckin)) || Date.parse(right.startsAt) - Date.parse(left.startsAt));
      this.setData({ items, loading: false });
      this.scheduleRefresh();
    } catch {
      this.setData({ loading: false, error: '签到任务暂时无法读取，正在自动重试。' });
      this.scheduleRefresh();
    }
  },
  stopScan() {
    this.scanVersion += 1;
    if (this.scanTimer) clearTimeout(this.scanTimer);
    this.scanTimer = null;
    if (this.scanHandler) wx.offBeaconUpdate(this.scanHandler);
    this.scanHandler = null;
    wx.stopBeaconDiscovery({ fail: () => {} });
    this.setData({ scanningId: '' });
  },
  async beginCheckin(event: WechatMiniprogram.BaseEvent) {
    const sessionId = String(event.currentTarget.dataset.id ?? '');
    const item = this.data.items.find((candidate) => candidate.id === sessionId);
    if (!item?.canCheckin || !item.device || this.data.submittingId) return;
    this.stopScan();
    const version = this.scanVersion;
    const expected = item.device;
    let mismatchedBeacon: WechatMiniprogram.BeaconInfo | null = null;
    this.setData({ scanningId: sessionId, error: '', success: '' });
    try {
      await new Promise<void>((resolve, reject) => wx.openBluetoothAdapter({ success: () => resolve(), fail: reject }));
      if (version !== this.scanVersion) return;
      this.scanHandler = ({ beacons }) => {
        const beacon = beacons.find((candidate) => candidate.uuid.toLowerCase() === expected.uuid.toLowerCase() && Number(candidate.major) === expected.major && Number(candidate.minor) === expected.minor);
        if (!beacon) {
          mismatchedBeacon = beacons.find((candidate) => candidate.uuid.toLowerCase() === expected.uuid.toLowerCase()) ?? mismatchedBeacon;
          return;
        }
        if (version !== this.scanVersion) return;
        this.stopScan();
        this.setData({ submittingId: sessionId });
        void callCommand('identity', { command: 'checkin.submit', sessionId, uuid: beacon.uuid, major: beacon.major, minor: beacon.minor, rssi: beacon.rssi }).then((response) => {
          const record = resultFrom<{ status: string }>(response);
          this.setData({ success: record.status === 'on_time' ? '签到成功，已记录为准时。' : '签到成功，已记录为迟到。' });
          return this.load();
        }).catch((cause) => { this.setData({ error: cause instanceof Error ? cause.message : '签到未完成，请重试。' }); })
          .finally(() => this.setData({ submittingId: '' }));
      };
      wx.onBeaconUpdate(this.scanHandler);
      await new Promise<void>((resolve, reject) => wx.startBeaconDiscovery({ uuids: [expected.uuid], success: () => resolve(), fail: reject }));
      if (version !== this.scanVersion) return;
      this.scanTimer = setTimeout(() => {
        if (version !== this.scanVersion) return;
        this.stopScan();
        const deviceName = expected.name ? `“${expected.name}”` : '本任务指定设备';
        const error = mismatchedBeacon
          ? `已发现同组蓝牙设备，但设备编号不匹配。本次必须使用${deviceName}，请联系管理员核对设备。`
          : `未发现${deviceName}，请靠近指定设备，并确认蓝牙、定位已开启。`;
        this.setData({ error });
      }, 15000);
    } catch (cause) {
      if (version !== this.scanVersion) return;
      this.stopScan();
      this.setData({ error: scanError(cause) });
    }
  },
  cancelScan() { this.stopScan(); },
  openLeave(event: WechatMiniprogram.BaseEvent) {
    const id = String(event.currentTarget.dataset.id ?? '');
    const item = this.data.items.find((candidate) => candidate.id === id);
    if (!item?.canLeave) return;
    this.stopScan();
    this.setData({ leaveSessionId: id, leaveReason: '', leaveImagePath: '', leaveError: '' });
  },
  closeLeave() { if (!this.data.leaveSubmitting) this.setData({ leaveSessionId: '', leaveReason: '', leaveImagePath: '', leaveError: '' }); },
  onLeaveReason(event: WechatMiniprogram.Input) { this.setData({ leaveReason: event.detail.value, leaveError: '' }); },
  chooseLeaveImage() {
    wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], success: ({ tempFiles }) => {
      const image = tempFiles[0];
      if (!image) return;
      if (image.size > 5 * 1024 * 1024) { this.setData({ leaveError: '证明图片不能超过 5 MB。' }); return; }
      this.setData({ leaveImagePath: image.tempFilePath, leaveError: '' });
    }, fail: (cause) => { if (!/cancel/i.test(String(cause.errMsg))) this.setData({ leaveError: '图片选择失败，请重试。' }); } });
  },
  async submitLeave() {
    if (this.data.leaveSubmitting) return;
    const item = this.data.items.find((candidate) => candidate.id === this.data.leaveSessionId);
    if (!item?.canLeave) return this.setData({ leaveError: '当前签到无法提交请假，请刷新任务状态。' });
    const reason = this.data.leaveReason.trim();
    if (reason.length < 5 || reason.length > 500) return this.setData({ leaveError: '请填写 5 至 500 字的请假说明。' });
    if (!this.data.leaveImagePath) return this.setData({ leaveError: '请添加一张证明图片。' });
    this.setData({ leaveSubmitting: true, leaveError: '' });
    try {
      const extension = /\.png$/i.test(this.data.leaveImagePath) ? 'png' : /\.webp$/i.test(this.data.leaveImagePath) ? 'webp' : 'jpg';
      const cloudPath = `checkin-leave/${item.id}/${item.memberProfileId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${extension}`;
      const uploaded = await uploadCloudFile({ cloudPath, filePath: this.data.leaveImagePath }) as { fileID: string };
      await callCommand('identity', { command: 'checkin.leave-submit', sessionId: item.id, reason, proofFileId: uploaded.fileID });
      this.setData({ leaveSessionId: '', leaveReason: '', leaveImagePath: '', success: '请假申请已提交，等待管理员审核。' });
      await this.load();
    } catch { this.setData({ leaveError: '请假申请未提交成功，请检查网络后重试。' }); }
    finally { this.setData({ leaveSubmitting: false }); }
  },
});
