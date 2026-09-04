import { isActivityScanCancelled, resolveActivityLocator } from '../../services/activity-entry';

Page({
  data: {
    name: '你好',
    organizationName: '成员信息登录后显示',
    pending: [] as Array<{ time: string; title: string; detail: string; action: string }>,
    scanError: '',
  },
  async goActivityEntry() {
    this.setData({ scanError: '' });
    try {
      const scan = await wx.scanCode({ onlyFromCamera: true });
      const locator = resolveActivityLocator({ path: scan.path || scan.result });
      if (!locator) {
        this.setData({ scanError: '没有识别到有效的活动信息，请扫描活动签到码。' });
        return;
      }
      const organizationId = encodeURIComponent(locator.organizationId);
      const activityId = encodeURIComponent(locator.activityId);
      wx.navigateTo({ url: `/pages/claim/index?organizationId=${organizationId}&activityId=${activityId}` });
    } catch (error) {
      if (!isActivityScanCancelled(error)) this.setData({ scanError: '二维码读取失败，请重新扫描活动签到码。' });
    }
  },
  goProfile() { wx.navigateTo({ url: '/pages/profile/index' }); },
  goTasks() { wx.navigateTo({ url: '/pages/task-list/index' }); },
});
