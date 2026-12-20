Component({
  data: {
    selected: 0,
    list: [
      { pagePath: '/pages/index/index', text: '待办' },
      { pagePath: '/pages/checkin/checkin', text: '考勤' },
      { pagePath: '/pages/tasks/tasks', text: '任务' },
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
