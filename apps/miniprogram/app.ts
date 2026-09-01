App({
  globalData: { mode: 'member' },
  onLaunch() {
    wx.cloud.init({ env: 'cloud1-d9gk91ogm6d9095ed', traceUser: true });
  },
});
