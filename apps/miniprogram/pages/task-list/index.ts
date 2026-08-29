import { callCommand } from '../../services/cloud';

const stateLabel: Record<string, string> = { submitted: '待评分', late: '已迟交，待评分', returned: '需修改', reviewed: '已评分' };

Page({
  data: { tasks: [] as Array<Record<string, unknown>>, loading: true, error: '' },
  onShow() { this.loadTasks(); },
  async loadTasks() {
    this.setData({ loading: true, error: '' });
    try {
      const response = await callCommand('task', { command: 'task.mine' });
      const result = (response as { result?: Array<Record<string, unknown>> }).result ?? [];
      this.setData({ tasks: result.map(item => ({ ...item, statusText: stateLabel[String(item.status)] ?? '已提交' })), loading: false });
    } catch {
      this.setData({ loading: false, error: '暂时无法加载任务，请稍后再试。' });
    }
  },
  resubmit(event: WechatMiniprogram.BaseEvent) {
    wx.navigateTo({ url: `/pages/task-submit/index?taskId=${event.currentTarget.dataset.taskId}` });
  },
});
