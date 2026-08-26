import { canSubmitTask } from '../../services/task-form';
import { callCommand } from '../../services/cloud';

Page({
  data: { taskId: '', text: '', link: '', uploadedFiles: 0, pendingUploads: 0, canSubmit: false, error: '' },
  onInput(event: WechatMiniprogram.Input) { const patch = { [event.currentTarget.dataset.field]: event.detail.value }; this.setData({ ...patch, canSubmit: canSubmitTask({ ...this.data, ...patch }) }); },
  async submit() { if (!this.data.canSubmit) return; try { await callCommand('task', { command: 'submit', taskId: this.data.taskId, text: this.data.text, link: this.data.link }); wx.showToast({ title: '已提交' }); } catch { this.setData({ error: '提交未完成，请检查网络后重试。' }); } },
});
