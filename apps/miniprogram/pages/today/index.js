var entry = require('../../services/activity-entry');

var beaconService = require('../../services/beacon');

function resultFrom(response) { return response && response.result ? response.result : response; }

Page({
  detectionSession: 0,
  pageVisible: false,
  data: { name: '你好', organizationName: '成员信息登录后显示', pending: [], beaconState: 'searching', beaconMessage: '正在寻找附近活动…', nearbyActivity: null, detectedBeacon: null, scanError: '', resolvingBeacon: false, headerTop: 24, headerRight: 96 },
  onLoad: function () {
    var menu = wx.getMenuButtonBoundingClientRect();
    var windowWidth = wx.getWindowInfo().windowWidth;
    this.setData({ headerTop: Math.max(20, menu.top), headerRight: Math.max(72, windowWidth - menu.left - 16) });
  },
  onShow: function () { this.pageVisible = true; this.startNearbyDetection(); },
  onHide: function () { this.pageVisible = false; this.detectionSession += 1; beaconService.stopBeaconDetection(); },
  onUnload: function () { this.pageVisible = false; this.detectionSession += 1; beaconService.stopBeaconDetection(); },
  startNearbyDetection: async function () {
    var self = this;
    var session = ++this.detectionSession;
    beaconService.stopBeaconDetection();
    this.setData({ beaconState: 'searching', beaconMessage: '正在寻找附近活动…', nearbyActivity: null, detectedBeacon: null, resolvingBeacon: false });
    try {
      var response = await wx.cloud.callFunction({ name: 'attendance', data: { command: 'attendance.beacon-discovery-config' } });
      if (!this.pageVisible || session !== this.detectionSession) return;
      var config = resultFrom(response);
      beaconService.beginBeaconDetection(config.uuids || [], function (beacon) {
        if (self.pageVisible && session === self.detectionSession) self.resolveBeacon(beacon, session);
      }, function (message) {
        if (self.pageVisible && session === self.detectionSession) self.setData({ beaconState: 'needs_action', beaconMessage: message });
      });
    } catch (_) {
      if (this.pageVisible && session === this.detectionSession) this.setData({ beaconState: 'needs_action', beaconMessage: '暂时无法获取签到设备，请稍后重试。' });
    }
  },
  resolveBeacon: async function (beacon, session) {
    session = session == null ? this.detectionSession : session;
    if (this.data.resolvingBeacon || this.data.nearbyActivity) return;
    var detected = { uuid: beacon.uuid, major: beacon.major, minor: beacon.minor };
    this.setData({ resolvingBeacon: true });
    try {
      var response = await wx.cloud.callFunction({ name: 'attendance', data: Object.assign({ command: 'attendance.resolve-beacon' }, detected) });
      if (!this.pageVisible || session !== this.detectionSession) return;
      var activity = resultFrom(response);
      beaconService.stopBeaconDetection();
      this.setData({ beaconState: 'found', beaconMessage: '已进入活动签到范围', nearbyActivity: activity, detectedBeacon: detected });
    } catch (_) {
      if (this.pageVisible && session === this.detectionSession) this.setData({ beaconMessage: '已发现设备，附近暂时没有可签到活动。' });
    } finally {
      if (session === this.detectionSession) this.setData({ resolvingBeacon: false });
    }
  },
  confirmBeaconCheckIn: function () {
    var activity = this.data.nearbyActivity;
    var beacon = this.data.detectedBeacon;
    if (!activity || !beacon) return;
    var query = 'organizationId=' + encodeURIComponent(activity.organizationId) + '&activityId=' + encodeURIComponent(activity.activityId) + '&uuid=' + encodeURIComponent(beacon.uuid) + '&major=' + beacon.major + '&minor=' + beacon.minor;
    wx.navigateTo({ url: '/pages/claim/index?' + query });
  },
  scanActivityCode: async function () {
    this.setData({ scanError: '' });
    try {
      var scan = await wx.scanCode({ onlyFromCamera: true });
      var locator = entry.resolveActivityLocator({ path: scan.path || scan.result });
      if (!locator) return this.setData({ scanError: '没有识别到有效的活动信息，请扫描活动签到码。' });
      wx.navigateTo({ url: '/pages/claim/index?organizationId=' + encodeURIComponent(locator.organizationId) + '&activityId=' + encodeURIComponent(locator.activityId) });
    } catch (error) {
      if (!entry.isActivityScanCancelled(error)) this.setData({ scanError: '二维码读取失败，请重新扫描活动签到码。' });
    }
  },
  goProfile: function () { wx.navigateTo({ url: '/pages/profile/index' }); },
  goTasks: function () { wx.navigateTo({ url: '/pages/task-list/index' }); }
});
