App({
  globalData: { mode: 'member' },
  onLaunch() {
    wx.cloud.init({ env: wx.cloud.DYNAMIC_CURRENT_ENV });
  },
});
