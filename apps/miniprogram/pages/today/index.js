Page({
  data: { name: '你好', organizationName: '成员信息登录后显示', pending: [] },
  goActivityEntry: function () { wx.navigateTo({ url: '/pages/claim/index' }); },
  goProfile: function () { wx.navigateTo({ url: '/pages/profile/index' }); },
  goTasks: function () { wx.navigateTo({ url: '/pages/task-list/index' }); }
});
