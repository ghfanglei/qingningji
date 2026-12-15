import {
  confirmVoiceAgentDraft,
  sendVoiceAgentChat,
  type MpAgentReply,
} from '../../utils/agentApi';
import {
  clearCachedSessionProfile,
  getDailyTodos,
  loginByWechat,
  setCachedSessionProfile,
  type MpCheckinSessionSummary,
  type MpTaskSummary,
  type MpUser,
} from '../../utils/coreApi';

interface WechatSiManager {
  onRecognize?: (res: { result: string }) => void;
  onStop?: (res: { result: string }) => void;
  onError?: (res: { msg: string }) => void;
  start: (opts: { duration: number; lang: string }) => void;
  stop: () => void;
}

Page({
  voiceManager: null as WechatSiManager | null,

  data: {
    loading: true,
    bound: false,
    user: null as MpUser | null,
    isTeacher: false,
    canManageCheckin: false,
    canManageTask: false,
    orgCount: 0,
    courseCount: 0,
    pendingCheckins: [] as MpCheckinSessionSummary[],
    pendingTasks: [] as MpTaskSummary[],
    errorText: '',

    // 教师语音助教浮窗（Voice-in, UI-out，全程零外放）
    voiceOpen: false,
    recording: false,
    voiceText: '',
    agentReply: null as MpAgentReply | null,
    agentLoading: false,
  },

  onLoad() {
    try {
      const requirePluginFn = (globalThis as { requirePlugin?: (name: string) => unknown })
        .requirePlugin;
      if (typeof requirePluginFn === 'function') {
        const plugin = requirePluginFn('WechatSI') as {
          getRecordRecognitionManager?: () => WechatSiManager;
        };
        if (plugin?.getRecordRecognitionManager) {
          const mgr = plugin.getRecordRecognitionManager();
          mgr.onStop = (res) => {
            this.setData({ recording: false, voiceText: res.result || '' });
            if (res.result?.trim()) {
              void this.submitAgentText(res.result.trim());
            }
          };
          mgr.onError = () => {
            this.setData({ recording: false });
          };
          this.voiceManager = mgr;
        }
      }
    } catch {
      // 模拟器或未配置 WechatSI 插件时降级为静音文字输入
    }
  },

  onShow() {
    this.getTabBar?.()?.setData?.({ selected: 0 });
    void this.loadTodos();
  },

  async loadTodos() {
    this.setData({ loading: true, errorText: '' });
    try {
      const login = await loginByWechat();
      if (!login.bound) {
        clearCachedSessionProfile();
        this.setData({
          loading: false,
          bound: false,
          user: null,
          isTeacher: false,
          canManageCheckin: false,
          canManageTask: false,
        });
        return;
      }

      const profile = login.sessionProfile;
      setCachedSessionProfile(profile);

      const todos = await getDailyTodos(profile.user.id);
      this.setData({
        loading: false,
        bound: true,
        user: profile.user,
        isTeacher: profile.user.baseRole === 'teacher',
        canManageCheckin: profile.capabilities.includes('checkin:manage'),
        canManageTask: profile.capabilities.includes('task:manage'),
        orgCount: todos.organizations.length,
        courseCount: todos.courses.length,
        pendingCheckins: todos.pendingCheckins,
        pendingTasks: todos.pendingTasks,
      });
    } catch (err) {
      this.setData({
        loading: false,
        errorText: err instanceof Error ? err.message : '加载今日待办失败',
      });
    }
  },

  onToggleVoicePanel() {
    this.setData({ voiceOpen: !this.data.voiceOpen });
  },

  onStartRecord() {
    if (!this.voiceManager) {
      this.setData({ errorText: '当前环境未启用 WechatSI 插件，请直接输入文字指令' });
      return;
    }
    this.setData({ recording: true, errorText: '' });
    this.voiceManager.start({ duration: 30000, lang: 'zh_CN' });
  },

  onStopRecord() {
    if (this.voiceManager && this.data.recording) {
      this.voiceManager.stop();
    }
  },

  onVoiceTextInput(e: WechatMiniprogram.Input) {
    this.setData({ voiceText: e.detail.value });
  },

  onSendVoiceText() {
    const text = this.data.voiceText.trim();
    if (!text) return;
    void this.submitAgentText(text);
  },

  async submitAgentText(text: string) {
    const userId = this.data.user?.id || (wx.getStorageSync('qingning_user_id') as string);
    if (!userId) return;
    this.setData({ agentLoading: true, errorText: '' });
    try {
      const reply = await sendVoiceAgentChat(userId, text);
      this.setData({ agentReply: reply, agentLoading: false });
    } catch (err) {
      this.setData({
        agentLoading: false,
        errorText: err instanceof Error ? err.message : '助教调用失败',
      });
    }
  },

  async onConfirmDraft() {
    const userId = this.data.user?.id || (wx.getStorageSync('qingning_user_id') as string);
    const draftId = this.data.agentReply?.card?.data?.draft?.id;
    if (!userId || !draftId) return;
    this.setData({ agentLoading: true });
    try {
      const res = await confirmVoiceAgentDraft(userId, draftId);
      this.setData({
        agentLoading: false,
        agentReply: {
          channel: 'miniprogram_voice',
          text: '考勤已发布！',
          qqNoticeText: res.qqNoticeText,
        },
      });
      wx.showToast({ title: '已确认发布', icon: 'success' });
    } catch (err) {
      this.setData({
        agentLoading: false,
        errorText: err instanceof Error ? err.message : '确认发布失败',
      });
    }
  },

  onCopyQqNotice() {
    const text = this.data.agentReply?.qqNoticeText;
    if (!text) return;
    wx.setClipboardData({ data: text });
  },

  onGoClaim() {
    wx.navigateTo({ url: '/pages/claim/claim' });
  },

  onGoCheckin() {
    wx.switchTab({ url: '/pages/checkin/checkin' });
  },

  onGoTasks() {
    wx.switchTab({ url: '/pages/tasks/tasks' });
  },
});
