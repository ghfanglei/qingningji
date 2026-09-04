var entry = require('../../services/activity-entry');

Page({
  data: { name: '你好', organizationName: '成员信息登录后显示', pending: [], scanError: '' },
  goActivityEntry: async function () {
    this.setData({ scanError: '' });
    try {
      var scan = await wx.scanCode({ onlyFromCamera: true });
      var locator = entry.resolveActivityLocator({ path: scan.path || scan.result });
      if (!locator) {
        this.setData({ scanError: '没有识别到有效的活动信息，请扫描活动签到码。' });
        return;
      }
      var organizationId = encodeURIComponent(locator.organizationId);
      var activityId = encodeURIComponent(locator.activityId);
      wx.navigateTo({ url: '/pages/claim/index?organizationId=' + organizationId + '&activityId=' + activityId });
    } catch (error) {
      if (!entry.isActivityScanCancelled(error)) this.setData({ scanError: '二维码读取失败，请重新扫描活动签到码。' });
    }
  },
  goProfile: function () { wx.navigateTo({ url: '/pages/profile/index' }); },
  goTasks: function () { wx.navigateTo({ url: '/pages/task-list/index' }); }
});
