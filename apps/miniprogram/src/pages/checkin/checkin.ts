import {
  createCheckinSession,
  getCheckinSessionDetail,
  listCheckinDevices,
  listCheckinSessions,
  listMyCheckinSessions,
  manualSupplementCheckin,
  submitBeaconCheckin,
  submitLeaveRequest,
  type MpCheckinDevice,
  type MpCheckinSessionItem,
  type MpSessionDetail,
} from '../../utils/checkinApi';
import { uploadCloudFile } from '../../services/cloud';
import {
  clearCachedSessionProfile,
  getMyScope,
  loginByWechat,
  setCachedSessionProfile,
  type MpCourse,
  type MpOrganization,
} from '../../utils/coreApi';

function diagnoseBeaconError(err: unknown): { message: string; needLocationSetting: boolean } {
  const msg = String((err as { errMsg?: string })?.errMsg ?? err ?? '');
  if (/auth deny|authorize|permission/i.test(msg)) {
    return {
      message: '请开启微信定位权限后重试',
      needLocationSetting: true,
    };
  }
  if (/11001|bluetooth|available.*false/i.test(msg)) {
    return { message: '请打开手机蓝牙后重试', needLocationSetting: false };
  }
  if (/11002|location/i.test(msg)) {
    return { message: '请打开手机定位服务后重试', needLocationSetting: false };
  }
  if (/11000|unsupport/i.test(msg)) {
    return { message: '当前设备不支持蓝牙签到，请联系教师补签', needLocationSetting: false };
  }
  return { message: '未检测到蓝牙设备信号，请靠近讲台重试', needLocationSetting: false };
}

Page({
  scanHandler: null as ((res: { beacons: WechatMiniprogram.BeaconInfo[] }) => void) | null,
  scanTimer: null as ReturnType<typeof setTimeout> | null,
  scanVersion: 0,

  data: {
    userId: '',
    isTeacher: false,
    mode: 'student' as 'student' | 'teacher',
    loading: true,
    errorText: '',
    successText: '',
    needLocationSetting: false,

    // 学生端状态
    mySessions: [] as MpCheckinSessionItem[],
    scanningSessionId: '',
    matchedBeacon: null as { sessionId: string; uuid: string; major: number; minor: number } | null,
    submitting: false,

    // 请假弹窗
    leaveSessionId: '',
    leaveReason: '',
    leaveImagePath: '',
    leaveSubmitting: false,

    // 教师轻发状态
    devices: [] as MpCheckinDevice[],
    courses: [] as MpCourse[],
    organizations: [] as MpOrganization[],
    teacherSessions: [] as MpCheckinSessionItem[],
    selectedCourseIdx: 0,
    selectedOrgIdx: 0,
    selectedDeviceIdx: 0,
    publishTitle: '课堂考勤',
    publishLocation: '教学楼',
    activeDetail: null as MpSessionDetail | null,
  },

  onShow() {
    this.getTabBar?.()?.setData?.({ selected: 1 });
    void this.initPage();
  },

  onHide() {
    this.stopBeaconScan();
  },

  onUnload() {
    this.stopBeaconScan();
  },

  async initPage() {
    this.setData({ loading: true, errorText: '', needLocationSetting: false });
    try {
      const login = await loginByWechat();
      if (!login.bound) {
        clearCachedSessionProfile();
        this.setData({
          loading: false,
          userId: '',
          isTeacher: false,
          errorText: '请先绑定账号后再使用考勤功能',
        });
        return;
      }
      setCachedSessionProfile(login.sessionProfile);
      const userId = login.sessionProfile.user.id;
      const isTeacher =
        login.sessionProfile.user.baseRole === 'teacher' ||
        login.sessionProfile.user.baseRole === 'system_admin';
      this.setData({
        userId,
        isTeacher,
        mode: isTeacher ? 'teacher' : 'student',
      });
      await this.refreshCurrentMode();
    } catch (err) {
      this.setData({
        loading: false,
        errorText: err instanceof Error ? err.message : '加载考勤页面失败',
      });
    }
  },

  async refreshCurrentMode() {
    const { userId, mode } = this.data;
    if (!userId) return;
    this.setData({ loading: true, errorText: '' });
    try {
      if (mode === 'student') {
        const mySessions = await listMyCheckinSessions();
        this.setData({ mySessions, loading: false });
      } else {
        const [devices, scope, teacherSessions] = await Promise.all([
          listCheckinDevices('approved'),
          getMyScope(),
          listCheckinSessions(),
        ]);
        this.setData({
          devices,
          courses: scope.courses,
          organizations: scope.organizations,
          teacherSessions,
          loading: false,
        });
      }
    } catch (err) {
      this.setData({
        loading: false,
        errorText: err instanceof Error ? err.message : '刷新考勤数据失败',
      });
    }
  },

  onSwitchMode(e: WechatMiniprogram.TouchEvent) {
    const nextMode = e.currentTarget.dataset.mode === 'teacher' ? 'teacher' : 'student';
    this.stopBeaconScan();
    this.setData({ mode: nextMode, activeDetail: null });
    void this.refreshCurrentMode();
  },

  stopBeaconScan() {
    this.scanVersion += 1;
    if (this.scanTimer) {
      clearTimeout(this.scanTimer);
      this.scanTimer = null;
    }
    if (this.scanHandler) {
      wx.offBeaconUpdate();
      this.scanHandler = null;
    }
    wx.stopBeaconDiscovery({ fail: () => {} });
    this.setData({ scanningSessionId: '' });
  },

  async onStartScan(e: WechatMiniprogram.TouchEvent) {
    const sessionId = String(e.currentTarget.dataset.id ?? '');
    const session = this.data.mySessions.find((s) => s.id === sessionId);
    if (!session) return;

    this.stopBeaconScan();
    const version = this.scanVersion;
    const expected = session.deviceSnapshot;

    this.setData({
      scanningSessionId: sessionId,
      matchedBeacon: null,
      errorText: '',
      successText: '',
      needLocationSetting: false,
    });

    try {
      // 检查定位权限，被拒时明确引导去设置
      const setting = await new Promise<WechatMiniprogram.GetSettingSuccessCallbackResult>(
        (resolve, reject) => wx.getSetting({ success: resolve, fail: reject })
      );
      if (setting.authSetting['scope.userLocation'] === false) {
        this.stopBeaconScan();
        this.setData({
          errorText: '微信定位权限已被拒绝，请点击「前往授权设置」开启后重试。',
          needLocationSetting: true,
        });
        return;
      }

      await new Promise<void>((resolve, reject) =>
        wx.openBluetoothAdapter({ success: () => resolve(), fail: reject })
      );
      if (version !== this.scanVersion) return;

      this.scanHandler = ({ beacons }) => {
        const hit = beacons.find(
          (b) =>
            b.uuid.toUpperCase() === expected.uuid.toUpperCase() &&
            Number(b.major) === expected.major &&
            Number(b.minor) === expected.minor
        );
        if (!hit || version !== this.scanVersion) return;
        this.stopBeaconScan();
        this.setData({
          matchedBeacon: {
            sessionId,
            uuid: hit.uuid,
            major: hit.major,
            minor: hit.minor,
          },
          successText: '信号正常，请点击「立即签到」',
        });
      };

      wx.onBeaconUpdate(this.scanHandler);
      await new Promise<void>((resolve, reject) =>
        wx.startBeaconDiscovery({
          uuids: [expected.uuid],
          success: () => resolve(),
          fail: reject,
        })
      );
      if (version !== this.scanVersion) return;

      this.scanTimer = setTimeout(() => {
        if (version !== this.scanVersion) return;
        this.stopBeaconScan();
        this.setData({
          errorText: '未检测到蓝牙设备信号，请靠近讲台并检查蓝牙与定位',
        });
      }, 15000);
    } catch (err) {
      if (version !== this.scanVersion) return;
      this.stopBeaconScan();
      const diag = diagnoseBeaconError(err);
      this.setData({
        errorText: diag.message,
        needLocationSetting: diag.needLocationSetting,
      });
    }
  },

  onOpenSetting() {
    wx.openSetting({
      success: () => {
        this.setData({ needLocationSetting: false, errorText: '' });
      },
    });
  },

  async onConfirmCheckin() {
    const { matchedBeacon, submitting } = this.data;
    if (!matchedBeacon || submitting) return;

    this.setData({ submitting: true, errorText: '' });
    try {
      const res = await submitBeaconCheckin(matchedBeacon);
      this.setData({
        matchedBeacon: null,
        successText:
          res.record.status === 'on_time'
            ? '打卡成功！已记录为准时到达。'
            : '打卡成功！已记录为迟到。',
      });
      await this.refreshCurrentMode();
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '打卡提交失败，请重试',
      });
    } finally {
      this.setData({ submitting: false });
    }
  },

  onOpenLeave(e: WechatMiniprogram.TouchEvent) {
    const sessionId = String(e.currentTarget.dataset.id ?? '');
    this.stopBeaconScan();
    this.setData({
      leaveSessionId: sessionId,
      leaveReason: '',
      leaveImagePath: '',
      errorText: '',
    });
  },

  onCloseLeave() {
    if (!this.data.leaveSubmitting) {
      this.setData({ leaveSessionId: '', leaveReason: '', leaveImagePath: '' });
    }
  },

  onLeaveReasonInput(e: WechatMiniprogram.Input) {
    this.setData({ leaveReason: e.detail.value });
  },

  onChooseLeaveImage() {
    wx.chooseMedia({
      count: 1,
      mediaType: ['image'],
      sourceType: ['album', 'camera'],
      success: ({ tempFiles }) => {
        const file = tempFiles[0];
        if (!file) return;
        if (file.size > 5 * 1024 * 1024) {
          this.setData({ errorText: '请假证明图片不能超过 5MB' });
          return;
        }
        this.setData({ leaveImagePath: file.tempFilePath });
      },
    });
  },

  async onSubmitLeave() {
    const { userId, leaveSessionId, leaveReason, leaveImagePath, leaveSubmitting } = this.data;
    if (!leaveSessionId || leaveSubmitting) return;
    if (!leaveReason.trim()) {
      this.setData({ errorText: '请填写请假原因' });
      return;
    }

    this.setData({ leaveSubmitting: true, errorText: '' });
    try {
      const proofFileIds: string[] = [];
      if (leaveImagePath) {
        const uploadRes = await uploadCloudFile({
          cloudPath: `leave-proofs/${userId}/${Date.now()}.jpg`,
          filePath: leaveImagePath,
        });
        if (uploadRes.fileID) proofFileIds.push(uploadRes.fileID);
      }

      await submitLeaveRequest({
        sessionId: leaveSessionId,
        reason: leaveReason.trim(),
        proofFileIds,
      });

      this.setData({
        leaveSessionId: '',
        leaveReason: '',
        leaveImagePath: '',
        successText: '请假申请已提交，等待老师审核。',
      });
      await this.refreshCurrentMode();
    } catch (err) {
      this.setData({
        errorText: err instanceof Error ? err.message : '请假提交失败',
      });
    } finally {
      this.setData({ leaveSubmitting: false });
    }
  },

  // --- 教师轻发考勤 ---
  onCourseChange(e: WechatMiniprogram.PickerChange) {
    this.setData({ selectedCourseIdx: Number(e.detail.value) });
  },
  onOrgChange(e: WechatMiniprogram.PickerChange) {
    this.setData({ selectedOrgIdx: Number(e.detail.value) });
  },
  onDeviceChange(e: WechatMiniprogram.PickerChange) {
    this.setData({ selectedDeviceIdx: Number(e.detail.value) });
  },
  onTitleInput(e: WechatMiniprogram.Input) {
    this.setData({ publishTitle: e.detail.value });
  },
  onLocationInput(e: WechatMiniprogram.Input) {
    this.setData({ publishLocation: e.detail.value });
  },

  async onQuickPublish() {
    const {
      userId,
      courses,
      organizations,
      devices,
      selectedCourseIdx,
      selectedOrgIdx,
      selectedDeviceIdx,
      publishTitle,
      publishLocation,
    } = this.data;

    const device = devices[selectedDeviceIdx];
    if (!device) {
      this.setData({ errorText: '暂无可用蓝牙设备' });
      return;
    }
    const course = courses[selectedCourseIdx];
    const org = organizations[selectedOrgIdx];
    if (!course && !org) {
      this.setData({ errorText: '请先创建课程或自定义组织' });
      return;
    }

    const now = Date.now();
    try {
      await createCheckinSession({
        title: publishTitle.trim() || '课堂考勤',
        location: publishLocation.trim() || '教室',
        ...(course ? { courseId: course.id } : {}),
        ...(org ? { orgIds: [org.id] } : {}),
        deviceId: device.id,
        startAt: now,
        onTimeDeadline: now + 10 * 60_000,
        endAt: now + 30 * 60_000,
      });
      this.setData({ successText: '考勤已发布' });
      await this.refreshCurrentMode();
    } catch (err) {
      this.setData({ errorText: err instanceof Error ? err.message : '发布考勤失败' });
    }
  },

  async onViewDetail(e: WechatMiniprogram.TouchEvent) {
    const sessionId = String(e.currentTarget.dataset.id ?? '');
    try {
      const detail = await getCheckinSessionDetail(sessionId);
      this.setData({ activeDetail: detail });
    } catch (err) {
      this.setData({ errorText: err instanceof Error ? err.message : '加载考勤明细失败' });
    }
  },

  async onEmergencySupplement(e: WechatMiniprogram.TouchEvent) {
    const targetUserId = String(e.currentTarget.dataset.uid ?? '');
    const sessionId = this.data.activeDetail?.session.id;
    if (!sessionId || !targetUserId) return;

    try {
      await manualSupplementCheckin({
        sessionId,
        targetUserId,
        status: 'on_time',
        reason: '现场核验补签',
      });
      const detail = await getCheckinSessionDetail(sessionId);
      this.setData({ activeDetail: detail, successText: '补签成功' });
    } catch (err) {
      this.setData({ errorText: err instanceof Error ? err.message : '应急补签失败' });
    }
  },
});
