import { silentLogin } from '../../utils/coreApi';
import { listMyTasks, type MpTaskItem } from '../../utils/taskApi';

Page({
  data: {
    activeTab: 'training' as 'training' | 'homework',
    tasks: [] as MpTaskItem[],
    loading: true,
    errorText: '',
  },

  onShow() {
    this.getTabBar?.()?.setData?.({ selected: 2 });
    void this.loadTasks();
  },

  async loadTasks() {
    this.setData({ loading: true, errorText: '' });
    try {
      const login = await silentLogin();
      wx.setStorageSync('qingning_user_id', login.user.id);
      const tasks = await listMyTasks(login.user.id, this.data.activeTab);
      this.setData({ tasks, loading: false });
    } catch (err) {
      this.setData({
        loading: false,
        errorText: err instanceof Error ? err.message : '加载任务失败',
      });
    }
  },

  onSwitchTab(e: WechatMiniprogram.TouchEvent) {
    const tab = e.currentTarget.dataset.tab === 'homework' ? 'homework' : 'training';
    this.setData({ activeTab: tab });
    void this.loadTasks();
  },

  onOpenSubmit(e: WechatMiniprogram.TouchEvent) {
    const taskId = String(e.currentTarget.dataset.id ?? '');
    const title = encodeURIComponent(String(e.currentTarget.dataset.title ?? '任务提交'));
    wx.navigateTo({ url: `/pages/task-submit/task-submit?taskId=${taskId}&title=${title}` });
  },
});
