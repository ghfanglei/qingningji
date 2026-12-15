import { initCloud } from './services/cloud';
import {
  clearCachedSessionProfile,
  loginByWechat,
  setCachedSessionProfile,
} from './utils/coreApi';

App({
  onLaunch() {
    if (wx.cloud) {
      void initCloud();
      void this.bootstrapSession();
    }
  },

  async bootstrapSession() {
    try {
      const res = await loginByWechat();
      if (res.bound) {
        setCachedSessionProfile(res.sessionProfile);
      } else {
        clearCachedSessionProfile();
        wx.reLaunch({ url: '/pages/claim/claim' });
      }
    } catch {
      // 网络或初始化异常时由页面加载时重试
    }
  },
});
