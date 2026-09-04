import { callCommand } from '../../services/cloud';
import {
  entryPresentationFor,
  resolveActivityLocator,
  validateEntryFields,
  type ActivityEntryFields,
  type ActivityEntryMode,
  type ActivityLocator,
} from '../../services/activity-entry';

type EntryActivity = {
  organizationId: string;
  activityId: string;
  name: string;
  startAt: string;
  endAt: string;
  location: string;
  entryMode: ActivityEntryMode;
  status: string;
};

type BeaconProof = { uuid: string; major: number; minor: number };

function resolveBeaconProof(options: Record<string, unknown>): BeaconProof | null {
  const uuid = typeof options.uuid === 'string' ? decodeURIComponent(options.uuid).trim() : '';
  const major = Number(options.major);
  const minor = Number(options.minor);
  return uuid && Number.isInteger(major) && Number.isInteger(minor) ? { uuid, major, minor } : null;
}

function resultFrom<T>(response: unknown): T {
  const value = response as { result?: T };
  return value?.result ?? (response as T);
}

Page({
  data: {
    locator: null as ActivityLocator | null,
    beacon: null as BeaconProof | null,
    activity: null as EntryActivity | null,
    fields: [] as ReturnType<typeof entryPresentationFor>['fields'],
    title: '',
    description: '',
    buttonText: '',
    name: '',
    unit: '',
    memberNo: '',
    loading: false,
    submitting: false,
    success: false,
    error: '',
  },

  onLoad(options: Record<string, unknown>) {
    const locator = resolveActivityLocator(options);
    this.setData({ beacon: resolveBeaconProof(options) });
    if (locator) void this.loadActivity(locator);
  },

  async scanActivityCode() {
    this.setData({ error: '' });
    try {
      const scan = await wx.scanCode({ onlyFromCamera: true });
      const locator = resolveActivityLocator({ path: scan.path || scan.result });
      if (!locator) return this.setData({ error: '没有识别到有效的活动信息，请扫描活动签到码。' });
      await this.loadActivity(locator);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error ?? '');
      if (!/cancel/i.test(message)) this.setData({ error: '二维码读取失败，请重新扫描活动签到码。' });
    }
  },

  async loadActivity(locator: ActivityLocator) {
    this.setData({ locator, activity: null, loading: true, success: false, error: '' });
    try {
      const response = await callCommand('attendance', {
        command: 'attendance.entry-context',
        organizationId: locator.organizationId,
        activityId: locator.activityId,
      });
      const activity = resultFrom<EntryActivity>(response);
      const presentation = entryPresentationFor(activity.entryMode);
      if (!presentation) throw new Error('Unsupported activity entry mode.');
      this.setData({ activity, ...presentation });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error ?? '');
      const unavailable = /cloud function|function.*(not found|不存在)|network|网络|未部署/i.test(message);
      this.setData({
        error: unavailable
          ? '签到服务尚未连接，请稍后重试。'
          : '活动不存在或签到码已失效，请向活动负责人获取新的签到码。',
      });
    } finally {
      this.setData({ loading: false });
    }
  },

  onInput(event: WechatMiniprogram.Input) {
    this.setData({ [event.currentTarget.dataset.field]: event.detail.value });
  },

  async submitEntry() {
    const locator = this.data.locator;
    const activity = this.data.activity;
    if (!locator || !activity) return;
    const beacon = this.data.beacon;
    if (!beacon) return this.setData({ error: '请靠近签到设备，在首页重新检测后进入活动。' });
    const form: ActivityEntryFields = {
      name: this.data.name,
      unit: this.data.unit,
      memberNo: this.data.memberNo,
    };
    const validationError = validateEntryFields(activity.entryMode, form);
    if (validationError) return this.setData({ error: validationError });
    this.setData({ submitting: true, error: '' });
    try {
      await callCommand('attendance', {
        command: 'attendance.check-in',
        organizationId: locator.organizationId,
        activityId: locator.activityId,
        name: this.data.name,
        unit: this.data.unit,
        memberNo: this.data.memberNo,
        uuid: beacon.uuid,
        major: beacon.major,
        minor: beacon.minor,
      });
      this.setData({ success: true });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error ?? '');
      const rosterMismatch = /member|roster|成员|名册/i.test(message);
      this.setData({
        error: rosterMismatch
          ? '未匹配到成员名册，请核对姓名和工号或学号。'
          : '签到未完成，请检查网络后重试。',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },

  scanAnother() {
    this.setData({ locator: null, activity: null, beacon: null, fields: [], success: false, name: '', unit: '', memberNo: '', error: '' });
  },
});
