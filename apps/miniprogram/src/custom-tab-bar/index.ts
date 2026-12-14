Component({
  data: {
    selected: 0,
    list: [
      { pagePath: '/pages/index/index', text: '今日待办' },
      { pagePath: '/pages/checkin/checkin', text: '考勤打卡' },
      { pagePath: '/pages/tasks/tasks', text: '实训与作业' },
      { pagePath: '/pages/profile/profile', text: '我的' },
    ],
  },
  methods: {
    switchTab(e: WechatMiniprogram.TouchEvent) {
      const { path, index } = e.currentTarget.dataset as { path?: string; index?: number };
      if (!path) return;
      if (typeof index === 'number') {
        this.setData({ selected: index });
      }
      wx.switchTab({ url: path });
    },
  },
});
