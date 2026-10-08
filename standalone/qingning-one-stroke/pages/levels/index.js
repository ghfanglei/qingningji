const { LEVELS } = require('../../game/levels');

Page({
  data: { levels: [] },
  onShow() {
    const progress = wx.getStorageSync('oneStrokeProgressV1') || {};
    const best = wx.getStorageSync('oneStrokeBestV1') || {};
    this.setData({ levels: LEVELS.map((level, index) => ({
      id: level.id,
      name: level.name,
      index,
      number: String(index + 1).padStart(2, '0'),
      size: `${level.size} × ${level.size}`,
      cleared: Boolean(progress[level.id]), bestSeconds: best[level.id] || 0,
    })) });
  },
  openLevel(event) {
    wx.navigateTo({ url: `/pages/play/index?level=${event.currentTarget.dataset.index}` });
  },
  onShareAppMessage() { return { title: '青柠一笔画，一起找出那条路', path: '/pages/home/index' }; },
});
