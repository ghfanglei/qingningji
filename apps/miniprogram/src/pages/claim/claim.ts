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
      this.setData({ errorText: '请输入账号和密码' });
      return;
    }

    this.setData({ submitting: true, errorText: '' });
    try {
      const res = await bindWechat(accountNo, password);
      setCachedSessionProfile(res.sessionProfile);

      if (res.mustChangePassword) {
        wx.showModal({
          title: '绑定成功',
          content: '当前为初始密码，请及时前往「我的」修改密码。',
          confirmText: '去修改',
          cancelText: '稍后',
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

      wx.showToast({ title: '绑定成功', icon: 'success' });
      setTimeout(() => {
        wx.reLaunch({ url: '/pages/index/index' });
      }, 600);
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '账号或密码错误',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },
});
