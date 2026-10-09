var destinations = {
    home: '/pages/today/index', checkin: '/pages/checkin/index', tasks: '/pages/task-list/index', profile: '/pages/profile/index',
};
Component({
    properties: { current: { type: String, value: '' } },
    methods: {
        select: function (event) {
            var _a;
            var destination = String((_a = event.currentTarget.dataset.destination) !== null && _a !== void 0 ? _a : '');
            var url = destinations[destination];
            if (url && destination !== this.data.current)
                wx.reLaunch({ url: url });
        },
    },
});
