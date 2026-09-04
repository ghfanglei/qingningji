import { isActivityScanCancelled, resolveActivityLocator } from '../../services/activity-entry';
import { beginBeaconDetection, stopBeaconDetection } from '../../services/beacon';
import { callCommand } from '../../services/cloud';

type DetectedBeacon = { uuid: string; major: number; minor: number };
type NearbyActivity = { organizationId: string; activityId: string; name: string; location: string; entryMode: string };

function resultFrom<T>(response: unknown): T {
  return (response as { result?: T })?.result ?? (response as T);
}

Page({
  detectionSession: 0,
  pageVisible: false,
  data: {
    name: '你好', organizationName: '成员信息登录后显示',
    pending: [] as Array<{ time: string; title: string; detail: string; action: string }>,
    beaconState: 'searching', beaconMessage: '正在寻找附近活动…',
    nearbyActivity: null as NearbyActivity | null, detectedBeacon: null as DetectedBeacon | null,
    scanError: '', resolvingBeacon: false, headerTop: 24, headerRight: 96,
  },
  onLoad() {
    const menu = wx.getMenuButtonBoundingClientRect();
    const windowWidth = wx.getWindowInfo().windowWidth;
    this.setData({
      headerTop: Math.max(20, menu.top),
      headerRight: Math.max(72, windowWidth - menu.left - 16),
    });
  },
  onShow() { this.pageVisible = true; void this.startNearbyDetection(); },
  onHide() { this.pageVisible = false; this.detectionSession += 1; stopBeaconDetection(); },
  onUnload() { this.pageVisible = false; this.detectionSession += 1; stopBeaconDetection(); },
  async startNearbyDetection() {
    const session = ++this.detectionSession;
    stopBeaconDetection();
    this.setData({ beaconState: 'searching', beaconMessage: '正在寻找附近活动…', nearbyActivity: null, detectedBeacon: null, resolvingBeacon: false });
    try {
      const response = await callCommand('attendance', { command: 'attendance.beacon-discovery-config' });
      if (!this.pageVisible || session !== this.detectionSession) return;
      const config = resultFrom<{ uuids: string[] }>(response);
      beginBeaconDetection(config.uuids || [], (beacon) => {
        if (this.pageVisible && session === this.detectionSession) void this.resolveBeacon(beacon, session);
      }, (message) => {
        if (this.pageVisible && session === this.detectionSession) this.setData({ beaconState: 'needs_action', beaconMessage: message });
      });
    } catch {
      if (this.pageVisible && session === this.detectionSession) this.setData({ beaconState: 'needs_action', beaconMessage: '暂时无法获取签到设备，请稍后重试。' });
    }
  },
  async resolveBeacon(beacon: WechatMiniprogram.BeaconInfo, session = this.detectionSession) {
    if (this.data.resolvingBeacon || this.data.nearbyActivity) return;
    const detected = { uuid: beacon.uuid, major: beacon.major, minor: beacon.minor };
    this.setData({ resolvingBeacon: true });
    try {
      const response = await callCommand('attendance', { command: 'attendance.resolve-beacon', ...detected });
      if (!this.pageVisible || session !== this.detectionSession) return;
      const activity = resultFrom<NearbyActivity>(response);
      stopBeaconDetection();
      this.setData({ beaconState: 'found', beaconMessage: '已进入活动签到范围', nearbyActivity: activity, detectedBeacon: detected });
    } catch {
      if (this.pageVisible && session === this.detectionSession) this.setData({ beaconMessage: '已发现设备，附近暂时没有可签到活动。' });
    } finally {
      if (session === this.detectionSession) this.setData({ resolvingBeacon: false });
    }
  },
  confirmBeaconCheckIn() {
    const activity = this.data.nearbyActivity;
    const beacon = this.data.detectedBeacon;
    if (!activity || !beacon) return;
    const query = [`organizationId=${encodeURIComponent(activity.organizationId)}`, `activityId=${encodeURIComponent(activity.activityId)}`, `uuid=${encodeURIComponent(beacon.uuid)}`, `major=${beacon.major}`, `minor=${beacon.minor}`].join('&');
    wx.navigateTo({ url: `/pages/claim/index?${query}` });
  },
  async scanActivityCode() {
    this.setData({ scanError: '' });
    try {
      const scan = await wx.scanCode({ onlyFromCamera: true });
      const locator = resolveActivityLocator({ path: scan.path || scan.result });
      if (!locator) return this.setData({ scanError: '没有识别到有效的活动信息，请扫描活动签到码。' });
      wx.navigateTo({ url: `/pages/claim/index?organizationId=${encodeURIComponent(locator.organizationId)}&activityId=${encodeURIComponent(locator.activityId)}` });
    } catch (error) {
      if (!isActivityScanCancelled(error)) this.setData({ scanError: '二维码读取失败，请重新扫描活动签到码。' });
    }
  },
  goProfile() { wx.navigateTo({ url: '/pages/profile/index' }); },
  goTasks() { wx.navigateTo({ url: '/pages/task-list/index' }); },
});
