import { bindWechat, setCachedSessionProfile } from '../../utils/coreApi';

Page({
  data: {
    accountNo: '',
    password: '',
    submitting: false,
    errorText: '',
  },

  onAccountNoInput(e: WechatMiniprogram.Input) {
    this.setData({ accountNo: e.detail.value.trim(), errorText: '' });
  },

  onPasswordInput(e: WechatMiniprogram.Input) {
    this.setData({ password: e.detail.value, errorText: '' });
  },

  async onSubmitBind() {
    const { accountNo, password, submitting } = this.data;
    if (submitting) return;
    if (!accountNo || !password) {
      this.setData({ errorText: '请输入学号/工号和登录密码' });
      return;
    }

    this.setData({ submitting: true, errorText: '' });
    try {
      const res = await bindWechat(accountNo, password);
      setCachedSessionProfile(res.sessionProfile);

      if (res.mustChangePassword) {
        wx.showModal({
          title: '绑定成功',
          content: '当前使用的是初始密码，建议前往「我的」页面及时修改密码。',
          confirmText: '去修改',
          cancelText: '稍后再说',
          success: (modalRes) => {
            if (modalRes.confirm) {
              wx.switchTab({ url: '/pages/profile/profile' });
            } else {
              wx.reLaunch({ url: '/pages/index/index' });
            }
          },
        });
        return;
      }

      wx.showToast({ title: '账号绑定成功', icon: 'success' });
      setTimeout(() => {
        wx.reLaunch({ url: '/pages/index/index' });
      }, 600);
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '绑定失败，请核对账号与密码',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },
});
