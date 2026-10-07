const destinations: Record<string, string> = {
  home: '/pages/today/index', checkin: '/pages/checkin/index', tasks: '/pages/task-list/index', profile: '/pages/profile/index',
};

Component({
  properties: { current: { type: String, value: '' } },
  methods: {
    select(event: WechatMiniprogram.BaseEvent) {
      const destination = String(event.currentTarget.dataset.destination ?? '');
      const url = destinations[destination];
      if (url && destination !== this.data.current) wx.reLaunch({ url });
    },
  },
});
