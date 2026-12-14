import { initCloud } from './services/cloud';

App({
  onLaunch() {
    if (wx.cloud) {
      void initCloud();
    }
  },
});
