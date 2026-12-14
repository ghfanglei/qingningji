import {
  confirmWebLogin,
  getMyScope,
  silentLogin,
  type MpCourse,
  type MpOrganization,
  type MpUser,
} from '../../utils/coreApi';
import {
  getStudentLearningDashboard,
  type MpCourseLearningStatus,
  type MpLearningDashboard,
} from '../../utils/taskApi';

Page({
  data: {
    user: null as MpUser | null,
    organizations: [] as MpOrganization[],
    courses: [] as MpCourse[],
    dashboardCourses: [] as MpCourseLearningStatus[],
    reminders: [] as MpLearningDashboard['reminders'],
    scanning: false,
    webChallengeInput: '',
    errorText: '',
  },

  onShow() {
    this.getTabBar?.()?.setData?.({ selected: 3 });
    void this.loadProfile();
  },

  async loadProfile() {
    try {
      const login = await silentLogin();
      wx.setStorageSync('qingning_user_id', login.user.id);
      const [scope, dashboard] = await Promise.all([
        getMyScope(login.user.id),
        getStudentLearningDashboard(login.user.id).catch(() => ({
          courses: [] as MpCourseLearningStatus[],
          reminders: [] as MpLearningDashboard['reminders'],
        })),
      ]);
      this.setData({
        user: scope.user,
        organizations: scope.organizations,
        courses: scope.courses,
        dashboardCourses: dashboard.courses,
        reminders: dashboard.reminders,
        errorText: '',
      });
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '加载个人档案失败',
      });
    }
  },

  onGoClaim() {
    wx.navigateTo({ url: '/pages/claim/claim' });
  },

  onWebChallengeInput(e: WechatMiniprogram.Input) {
    this.setData({ webChallengeInput: e.detail.value || '' });
  },

  async onConfirmWebCode() {
    const userId = this.data.user?.id || (wx.getStorageSync('qingning_user_id') as string);
    const challengeId = this.data.webChallengeInput.trim();
    if (!userId || this.data.scanning) return;
    if (!challengeId) {
      this.setData({ errorText: '请输入 Web 登录确认码' });
      return;
    }

    this.setData({ scanning: true, errorText: '' });
    try {
      await confirmWebLogin(userId, challengeId);
      this.setData({ webChallengeInput: '' });
      wx.showToast({ title: 'Web 端已确认登录', icon: 'success' });
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '确认登录失败',
      });
    } finally {
      this.setData({ scanning: false });
    }
  },

  async onScanWebLogin() {
    const userId = this.data.user?.id || (wx.getStorageSync('qingning_user_id') as string);
    if (!userId || this.data.scanning) return;

    this.setData({ scanning: true, errorText: '' });
    try {
      const scanRes = await new Promise<WechatMiniprogram.ScanCodeSuccessCallbackResult>(
        (resolve, reject) => {
          wx.scanCode({
            onlyFromCamera: false,
            success: resolve,
            fail: reject,
          });
        }
      );
      const challengeId = (scanRes.result || '').trim();
      if (!challengeId) {
        throw new Error('未识别到有效的 Web 登录二维码');
      }

      await confirmWebLogin(userId, challengeId);
      wx.showToast({ title: 'Web 端已确认登录', icon: 'success' });
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '扫码登录失败',
      });
    } finally {
      this.setData({ scanning: false });
    }
  },
});
