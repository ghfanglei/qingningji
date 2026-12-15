import {
  changePassword,
  clearCachedSessionProfile,
  confirmWebLogin,
  getMyScope,
  loginByWechat,
  setCachedSessionProfile,
  unbindWechat,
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
    showPwdForm: false,
    oldPassword: '',
    newPassword: '',
    pwdSubmitting: false,
    canManageCheckin: false,
    canManageTask: false,
    errorText: '',
  },

  onShow() {
    this.getTabBar?.()?.setData?.({ selected: 3 });
    void this.loadProfile();
  },

  async loadProfile() {
    try {
      const login = await loginByWechat();
      if (!login.bound) {
        clearCachedSessionProfile();
        this.setData({ user: null, organizations: [], courses: [] });
        return;
      }

      const profile = login.sessionProfile;
      setCachedSessionProfile(profile);
      const [scope, dashboard] = await Promise.all([
        getMyScope(profile.user.id),
        getStudentLearningDashboard(profile.user.id).catch(() => ({
          courses: [] as MpCourseLearningStatus[],
          reminders: [] as MpLearningDashboard['reminders'],
        })),
      ]);
      this.setData({
        user: profile.user,
        organizations: scope.organizations,
        courses: scope.courses,
        dashboardCourses: dashboard.courses,
        reminders: dashboard.reminders,
        canManageCheckin: profile.capabilities.includes('checkin:manage'),
        canManageTask: profile.capabilities.includes('task:manage'),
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

  onTogglePwdForm() {
    this.setData({ showPwdForm: !this.data.showPwdForm, errorText: '' });
  },

  onOldPasswordInput(e: WechatMiniprogram.Input) {
    this.setData({ oldPassword: e.detail.value, errorText: '' });
  },

  onNewPasswordInput(e: WechatMiniprogram.Input) {
    this.setData({ newPassword: e.detail.value, errorText: '' });
  },

  async onSubmitChangePassword() {
    const userId = this.data.user?.id || (wx.getStorageSync('qingning_user_id') as string);
    const { oldPassword, newPassword, pwdSubmitting } = this.data;
    if (!userId || pwdSubmitting) return;
    if (newPassword.length < 6) {
      this.setData({ errorText: '新密码长度至少为 6 位' });
      return;
    }

    this.setData({ pwdSubmitting: true, errorText: '' });
    try {
      const res = await changePassword(
        userId,
        oldPassword.trim() ? oldPassword : undefined,
        newPassword
      );
      setCachedSessionProfile(res.sessionProfile);
      this.setData({
        user: res.sessionProfile.user,
        showPwdForm: false,
        oldPassword: '',
        newPassword: '',
      });
      wx.showToast({ title: '密码修改成功', icon: 'success' });
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '修改密码失败',
      });
    } finally {
      this.setData({ pwdSubmitting: false });
    }
  },

  onUnbindWechat() {
    const userId = this.data.user?.id || (wx.getStorageSync('qingning_user_id') as string);
    if (!userId) return;

    wx.showModal({
      title: '确认解绑微信',
      content: '解绑后需重新输入账号与密码方可登录此小程序，是否继续？',
      success: async (modalRes) => {
        if (!modalRes.confirm) return;
        try {
          await unbindWechat(userId);
          clearCachedSessionProfile();
          wx.showToast({ title: '已解绑微信', icon: 'success' });
          setTimeout(() => {
            wx.reLaunch({ url: '/pages/claim/claim' });
          }, 500);
        } catch (err) {
          this.setData({
            errorText: err instanceof Error ? err.message : '解绑失败',
          });
        }
      },
    });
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
