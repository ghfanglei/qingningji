var entry = require('../../services/activity-entry');

function resultFrom(response) { return response && response.result ? response.result : response; }
function resolveBeaconProof(options) {
  var uuid = typeof options.uuid === 'string' ? decodeURIComponent(options.uuid).trim() : '';
  var major = Number(options.major);
  var minor = Number(options.minor);
  return uuid && Number.isInteger(major) && Number.isInteger(minor) ? { uuid: uuid, major: major, minor: minor } : null;
}

Page({
  data: { locator: null, activity: null, beacon: null, fields: [], title: '', description: '', buttonText: '', name: '', unit: '', memberNo: '', loading: false, submitting: false, success: false, error: '' },
  onLoad: function (options) {
    var locator = entry.resolveActivityLocator(options || {});
    this.setData({ beacon: resolveBeaconProof(options || {}) });
    if (locator) this.loadActivity(locator);
  },
  scanActivityCode: async function () {
    this.setData({ error: '' });
    try {
      var scan = await wx.scanCode({ onlyFromCamera: true });
      var locator = entry.resolveActivityLocator({ path: scan.path || scan.result });
      if (!locator) return this.setData({ error: '没有识别到有效的活动信息，请扫描活动签到码。' });
      await this.loadActivity(locator);
    } catch (error) {
      var message = error && error.message ? error.message : String(error || '');
      if (!/cancel/i.test(message)) this.setData({ error: '二维码读取失败，请重新扫描活动签到码。' });
    }
  },
  loadActivity: async function (locator) {
    this.setData({ locator: locator, activity: null, loading: true, success: false, error: '' });
    try {
      var response = await wx.cloud.callFunction({ name: 'attendance', data: { command: 'attendance.entry-context', organizationId: locator.organizationId, activityId: locator.activityId } });
      var activity = resultFrom(response);
      var presentation = entry.entryPresentationFor(activity.entryMode);
      if (!presentation) throw new Error('Unsupported activity entry mode.');
      this.setData({ activity: activity, fields: presentation.fields, title: presentation.title, description: presentation.description, buttonText: presentation.buttonText });
    } catch (error) {
      var message = error && error.message ? error.message : String(error || '');
      var unavailable = /cloud function|function.*(not found|不存在)|network|网络|未部署/i.test(message);
      this.setData({ error: unavailable ? '签到服务尚未连接，请稍后重试。' : '活动不存在或签到码已失效，请向活动负责人获取新的签到码。' });
    } finally { this.setData({ loading: false }); }
  },
  onInput: function (event) { var field = event.currentTarget.dataset.field; this.setData({ [field]: event.detail.value }); },
  submitEntry: async function () {
    var locator = this.data.locator;
    var activity = this.data.activity;
    if (!locator || !activity) return;
    var beacon = this.data.beacon;
    if (!beacon) return this.setData({ error: '请靠近签到设备，在首页重新检测后进入活动。' });
    var validationError = entry.validateEntryFields(activity.entryMode, { name: this.data.name, unit: this.data.unit, memberNo: this.data.memberNo });
    if (validationError) return this.setData({ error: validationError });
    this.setData({ submitting: true, error: '' });
    try {
      await wx.cloud.callFunction({ name: 'attendance', data: { command: 'attendance.check-in', organizationId: locator.organizationId, activityId: locator.activityId, name: this.data.name, unit: this.data.unit, memberNo: this.data.memberNo, uuid: beacon.uuid, major: beacon.major, minor: beacon.minor } });
      this.setData({ success: true });
    } catch (error) {
      var message = error && error.message ? error.message : String(error || '');
      this.setData({ error: /member|roster|成员|名册/i.test(message) ? '未匹配到成员名册，请核对姓名和工号或学号。' : '签到未完成，请检查网络后重试。' });
    } finally { this.setData({ submitting: false }); }
  },
  scanAnother: function () { this.setData({ locator: null, activity: null, beacon: null, fields: [], success: false, name: '', unit: '', memberNo: '', error: '' }); }
});
