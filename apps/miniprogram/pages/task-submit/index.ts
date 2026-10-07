import { canSubmitTask } from '../../services/task-form';
import { validateTaskUploadFile } from '../../services/task-form';
import { callCommand, uploadCloudFile } from '../../services/cloud';

const fileRule = { fileTypes: '不限制', maxFileSizeMb: 20 };

Page({
  data: { taskId: '', organizationId: '', managerId: '', taskName: '任务提交', taskReady: false, text: '', link: '', uploadedFiles: 0, pendingUploads: 0, uploadedFileName: '', uploadedFileIds: [] as string[], canSubmit: false, submitting: false, error: '', fileRule, contentTop: 68 },
  async onLoad(options: { taskId?: string; organizationId?: string; managerId?: string }) {
    const menu = wx.getMenuButtonBoundingClientRect();
    this.setData({ contentTop: Math.max(68, menu.bottom + 16) });
    const taskId = options.taskId ? decodeURIComponent(options.taskId) : '';
    if (!taskId) return this.setData({ error: '未指定任务，请从“我的任务”进入。' });
    const organizationId = options.organizationId ? decodeURIComponent(options.organizationId) : '';
    const managerId = options.managerId ? decodeURIComponent(options.managerId) : '';
    this.setData({ taskId, organizationId, managerId });
    try {
      const response = await callCommand('task', { command: 'task.mine', organizationId, managerId });
      const tasks = (response as { result?: Array<{ taskId: string; name?: string; fileTypes?: string; maxFileSizeMb?: number }> }).result ?? [];
      const task = tasks.find((item) => item.taskId === taskId);
      if (!task) throw new Error('Task not found.');
      this.setData({ taskName: task.name || '任务提交', taskReady: true, fileRule: { fileTypes: task.fileTypes || '不限制', maxFileSizeMb: task.maxFileSizeMb || 20 } });
    } catch { this.setData({ error: '暂时无法读取任务要求，请返回任务列表重试。' }); }
  },
  goBack() { wx.navigateBack(); },
  onInput(event: WechatMiniprogram.Input) { const patch = { [event.currentTarget.dataset.field]: event.detail.value }; this.setData({ ...patch, canSubmit: canSubmitTask({ ...this.data, ...patch }) }); },
  chooseFile() {
    wx.chooseMessageFile({
      count: 1,
      type: 'file',
      success: async ({ tempFiles }) => {
        const file = tempFiles[0];
        if (!file) return;
        const validation = validateTaskUploadFile(file, this.data.fileRule);
        if (!validation.valid) return this.setData({ error: validation.error });
        this.setData({ pendingUploads: 1, error: '' });
        try {
          const uploaded = await uploadCloudFile({ cloudPath: `task-submissions/${this.data.taskId}/${Date.now()}-${file.name.replace(/[\\/:*?"<>|]/g, '_')}`, filePath: file.path }) as { fileID: string };
          this.setData({ uploadedFiles: 1, pendingUploads: 0, uploadedFileName: file.name, uploadedFileIds: [uploaded.fileID], canSubmit: canSubmitTask({ ...this.data, uploadedFiles: 1, pendingUploads: 0 }) });
        } catch {
          this.setData({ pendingUploads: 0, error: '文件上传未完成，请检查网络后重试。' });
        }
      },
    });
  },
  async submit() {
    if (!this.data.canSubmit || !this.data.taskReady || this.data.submitting) return;
    this.setData({ submitting: true, error: '' });
    try {
      await callCommand('task', { command: 'task.submit', organizationId: this.data.organizationId, managerId: this.data.managerId, taskId: this.data.taskId, content: this.data.text.trim(), link: this.data.link.trim(), fileIds: this.data.uploadedFileIds });
      wx.showToast({ title: '已提交' });
      wx.navigateBack();
    } catch { this.setData({ error: '提交未完成，请检查任务要求和网络后重试。' }); }
    finally { this.setData({ submitting: false }); }
  },
});
