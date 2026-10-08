const { LEVELS } = require('../../game/levels');

Page({
  data: { dateText: '', cleared: 0, total: LEVELS.length, nextIndex: 0, nextName: LEVELS[0].name },
  onShow() {
    const now = new Date(Date.now() + 8 * 60 * 60 * 1000);
    const progress = wx.getStorageSync('oneStrokeProgressV1') || {};
    const nextIndex = LEVELS.findIndex((level) => !progress[level.id]);
    const index = nextIndex < 0 ? 0 : nextIndex;
    this.setData({
      dateText: `${now.getUTCMonth() + 1}月${now.getUTCDate()}日`,
      cleared: LEVELS.filter((level) => Boolean(progress[level.id])).length,
      nextIndex: index,
      nextName: LEVELS[index].name,
    });
  },
  goDaily() { wx.navigateTo({ url: '/pages/play/index?mode=daily' }); },
  goNext() { wx.navigateTo({ url: `/pages/play/index?level=${this.data.nextIndex}` }); },
  goLevels() { wx.navigateTo({ url: '/pages/levels/index' }); },
  onShareAppMessage() { return { title: '来青柠一笔画，看看你能一笔走多远', path: '/pages/home/index' }; },
});
