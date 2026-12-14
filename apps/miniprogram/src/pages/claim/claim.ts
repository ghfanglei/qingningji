import { claimStudentIdentity, silentLogin } from '../../utils/coreApi';

Page({
  data: {
    studentNo: '',
    name: '',
    submitting: false,
    errorText: '',
  },

  onStudentNoInput(e: WechatMiniprogram.Input) {
    this.setData({ studentNo: e.detail.value.trim(), errorText: '' });
  },

  onNameInput(e: WechatMiniprogram.Input) {
    this.setData({ name: e.detail.value.trim(), errorText: '' });
  },

  async onSubmitClaim() {
    const { studentNo, name, submitting } = this.data;
    if (submitting) return;
    if (!studentNo || !name) {
      this.setData({ errorText: '请输入完整的学号和姓名' });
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

      const claimed = await claimStudentIdentity(userId, studentNo, name);
      wx.setStorageSync('qingning_user_id', claimed.user.id);
      wx.showToast({ title: '身份认领成功', icon: 'success' });
      setTimeout(() => {
        wx.reLaunch({ url: '/pages/index/index' });
      }, 600);
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '认领失败，请核对学号与姓名',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },
});
