import {
  clearCachedSessionProfile,
  loginByWechat,
  setCachedSessionProfile,
} from '../../utils/coreApi';
import { listMyTasks, type MpTaskItem } from '../../utils/taskApi';

interface MpTaskViewItem extends MpTaskItem {
  statusLabel: string;
  actionLabel: string;
}

function decorateTask(task: MpTaskItem): MpTaskViewItem {
  const p = task.myParticipant;
  let statusLabel = '未提交';
  let actionLabel = '提交';
  if (p?.status === 'graded') {
    statusLabel = '已发布';
    actionLabel = '查看';
  } else if (p?.status === 'submitted') {
    statusLabel = '待批改';
    actionLabel = '查看';
  } else if (p?.status === 'returned') {
    statusLabel = p.preserveOnTimeOnResubmit ? '需修改（不扣迟交分）' : '需修改';
    actionLabel = '去修改';
  }
  return { ...task, statusLabel, actionLabel };
}

Page({
  data: {
    activeTab: 'training' as 'training' | 'homework',
    tasks: [] as MpTaskViewItem[],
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
      const login = await loginByWechat();
      if (!login.bound) {
        clearCachedSessionProfile();
        this.setData({ tasks: [], loading: false, errorText: '请先绑定账号' });
        return;
      }
      setCachedSessionProfile(login.sessionProfile);
      const rawTasks = await listMyTasks(this.data.activeTab);
      this.setData({ tasks: rawTasks.map(decorateTask), loading: false });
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
    const title = encodeURIComponent(String(e.currentTarget.dataset.title ?? '任务'));
    wx.navigateTo({ url: `/pages/task-submit/task-submit?taskId=${taskId}&title=${title}` });
  },
});
