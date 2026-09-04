Page({
  data: {
    name: '你好',
    organizationName: '成员信息登录后显示',
    pending: [] as Array<{ time: string; title: string; detail: string; action: string }>,
  },
  goActivityEntry() { wx.navigateTo({ url: '/pages/claim/index' }); },
  goProfile() { wx.navigateTo({ url: '/pages/profile/index' }); },
  goTasks() { wx.navigateTo({ url: '/pages/task-list/index' }); },
});
