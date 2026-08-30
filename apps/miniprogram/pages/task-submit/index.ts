import { canSubmitTask } from '../../services/task-form';
import { validateTaskUploadFile } from '../../services/task-form';
import { callCommand } from '../../services/cloud';

const fileRule = { fileTypes: 'PDF、Word', maxFileSizeMb: 20 };

Page({
  data: { taskId: '', text: '', link: '', uploadedFiles: 0, pendingUploads: 0, uploadedFileName: '', uploadedFileIds: [] as string[], canSubmit: false, error: '', fileRule },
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
          const uploaded = await wx.cloud.uploadFile({ cloudPath: `task-submissions/${this.data.taskId || 'draft'}/${Date.now()}-${file.name}`, filePath: file.path });
          this.setData({ uploadedFiles: 1, pendingUploads: 0, uploadedFileName: file.name, uploadedFileIds: [uploaded.fileID], canSubmit: canSubmitTask({ ...this.data, uploadedFiles: 1, pendingUploads: 0 }) });
        } catch {
          this.setData({ pendingUploads: 0, error: '文件上传未完成，请检查网络后重试。' });
        }
      },
    });
  },
  async submit() { if (!this.data.canSubmit) return; try { await callCommand('task', { command: 'task.submit', taskId: this.data.taskId, content: this.data.text, link: this.data.link, fileIds: this.data.uploadedFileIds }); wx.showToast({ title: '已提交' }); } catch { this.setData({ error: '提交未完成，请检查网络后重试。' }); } },
});
