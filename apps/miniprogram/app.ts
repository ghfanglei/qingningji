import { initCloud } from './services/cloud';

App({
  globalData: { mode: 'member', identitySession: null },
  onLaunch() {
    void initCloud().catch(() => { /* 页面会显示环境连接错误 */ });
  },
});
