import { uploadCloudFile } from '../../services/cloud';
import { silentLogin } from '../../utils/coreApi';
import { registerPrivateFile, submitTaskWork } from '../../utils/taskApi';

Page({
  data: {
    taskId: '',
    taskTitle: '',
    textContent: '',
    linkUrl: '',
    attachments: [] as Array<{ fileId: string; fileName: string; sizeBytes: number }>,
    submitting: false,
    errorText: '',
  },

  onLoad(query: Record<string, string | undefined>) {
    this.setData({
      taskId: query.taskId ?? '',
      taskTitle: decodeURIComponent(query.title ?? '任务提交'),
    });
  },

  onTextInput(e: WechatMiniprogram.Input) {
    this.setData({ textContent: e.detail.value, errorText: '' });
  },

  onLinkInput(e: WechatMiniprogram.Input) {
    this.setData({ linkUrl: e.detail.value.trim(), errorText: '' });
  },

  onChooseFile() {
    const userId = (wx.getStorageSync('qingning_user_id') as string) || 'anon';
    wx.chooseMessageFile({
      count: 3,
      type: 'file',
      success: async ({ tempFiles }) => {
        for (const f of tempFiles) {
          if (f.size > 5 * 1024 * 1024) {
            this.setData({ errorText: `文件 ${f.name} 超过 5MB 限制` });
            return;
          }
          try {
            const uploadRes = await uploadCloudFile({
              cloudPath: `task-submissions/${this.data.taskId}/${userId}/${Date.now()}_${f.name}`,
              filePath: f.path,
            });
            await registerPrivateFile(userId, {
              fileId: uploadRes.fileID,
              fileName: f.name,
              sizeBytes: f.size,
              scopeType: 'course',
              scopeId: this.data.taskId,
            });
            this.setData({
              attachments: [
                ...this.data.attachments,
                { fileId: uploadRes.fileID, fileName: f.name, sizeBytes: f.size },
              ],
            });
          } catch (err) {
            this.setData({
              errorText: err instanceof Error ? err.message : '附件上传失败',
            });
          }
        }
      },
    });
  },

  async onSubmit() {
    const { taskId, textContent, linkUrl, attachments, submitting } = this.data;
    if (submitting || !taskId) return;
    if (!textContent.trim() && !linkUrl.trim() && attachments.length === 0) {
      this.setData({ errorText: '请至少填写文本内容、链接或上传一个附件' });
      return;
    }

    this.setData({ submitting: true, errorText: '' });
    try {
      let userId = wx.getStorageSync('qingning_user_id') as string;
      if (!userId) {
        const login = await silentLogin();
        userId = login.user.id;
        wx.setStorageSync('qingning_user_id', userId);
      }

      const idempotencyKey = `mp_${taskId}_${userId}_${Date.now()}`;
      await submitTaskWork(userId, {
        taskId,
        textContent: textContent.trim() || undefined,
        linkUrl: linkUrl.trim() || undefined,
        attachments,
        idempotencyKey,
      });

      wx.showToast({ title: '提交成功', icon: 'success' });
      setTimeout(() => {
        wx.navigateBack();
      }, 600);
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '提交失败，请重试',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },
});
