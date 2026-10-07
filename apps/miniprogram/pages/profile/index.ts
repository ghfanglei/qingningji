import { callCommand } from '../../services/cloud';
import { identityLoadError, scanAndConfirmWebLogin, webLoginScanError } from '../../services/web-login';

type Organization = { id: string; name: string; memberName: string; memberNo: string; memberProfileId?: string; personType: 'student' | 'employee' | 'unspecified'; grants?: Array<{ role: string }> };
type IdentitySession = { organizations: Organization[] };

function resultFrom<T>(response: unknown): T {
  return (response as { result?: T })?.result ?? (response as T);
}

Page({
  data: {
    loading: true,
    name: '', avatarText: '我', memberNo: '', organizationName: '', personTypeLabel: '', roleLabel: '', contentTop: 68,
    error: '', loginStatus: '', organizationId: '', canApply: false, applicationPurpose: '', feeAcknowledged: false, applicationStatus: '', applicationBusy: false, applicationDialogOpen: false, applicationError: '',
  },
  onLoad() { const menu = wx.getMenuButtonBoundingClientRect(); this.setData({ contentTop: Math.max(68, menu.bottom + 16) }); },
  onShow() { void this.loadIdentity(); },
  async loadIdentity() {
    this.setData({ loading: true, error: '' });
    try {
      const session = resultFrom<IdentitySession>(await callCommand('identity', { command: 'identity.session' }));
      const superAdminOrganization = session.organizations.find((item) => item.grants?.some((grant) => grant.role === 'super_admin'));
      const organization = superAdminOrganization ?? session.organizations.find((item) => item.memberProfileId) ?? session.organizations[0];
      const roleLabel = superAdminOrganization ? '超级管理员' : organization?.grants?.some((grant) => grant.role === 'admin') ? '管理员' : '';
      const canApply = Boolean(organization?.memberProfileId && !roleLabel);
      this.setData({
        name: organization?.memberName || roleLabel,
        avatarText: organization?.memberName?.slice(0, 1) || (superAdminOrganization ? '超' : '我'),
        memberNo: organization?.memberNo ?? '',
        organizationName: organization?.name ?? '',
        personTypeLabel: organization?.personType === 'student' ? '学生' : organization?.personType === 'employee' ? '员工' : '成员',
        organizationId: organization?.id ?? '', canApply, roleLabel, applicationStatus: '', applicationDialogOpen: false,
      });
      if (organization?.id && !roleLabel) {
        const applications = resultFrom<Array<{ status: string }>>(await callCommand('identity', { command: 'identity.manager-application.mine', organizationId: organization.id }));
        const latest = applications[0];
        this.setData({ applicationStatus: latest?.status === 'pending' ? '管理员申请待超级管理员审核' : latest?.status === 'approved' ? canApply ? '管理员权限已停用，可重新申请' : '管理员申请已通过' : latest?.status === 'rejected' ? '上次管理员申请未通过，可重新提交' : '' });
      }
    } catch (error) {
      this.setData({ error: identityLoadError(error) });
    } finally {
      this.setData({ loading: false });
    }
  },
  async scanWebLogin() {
    this.setData({ loginStatus: '', error: '' });
    try {
      const result = await scanAndConfirmWebLogin({
        scan: () => wx.scanCode({ onlyFromCamera: true }),
        confirm: () => wx.showModal({ title: '确认网页登录', content: '确认后，当前微信账号将在扫码的网页上登录。', confirmText: '确认登录' }),
        submit: (challengeId) => callCommand('identity', { command: 'identity.confirm-web-login', challengeId }),
      });
      if (result === 'confirmed') this.setData({ loginStatus: '已确认，网页正在登录。' });
    } catch (error) {
      const message = webLoginScanError(error);
      if (message) this.setData({ error: message });
    }
  },
  openApplication() {
    if (!this.data.canApply || this.data.applicationStatus === '管理员申请待超级管理员审核') return;
    this.setData({ applicationDialogOpen: true, applicationPurpose: '', feeAcknowledged: false, applicationError: '' });
  },
  closeApplication() {
    if (!this.data.applicationBusy) this.setData({ applicationDialogOpen: false, applicationError: '' });
  },
  onApplicationPurpose(event: WechatMiniprogram.Input) { this.setData({ applicationPurpose: event.detail.value, applicationError: '' }); },
  onFeeAcknowledgement(event: { detail: { value: string[] } }) { this.setData({ feeAcknowledged: event.detail.value.includes('acknowledged'), applicationError: '' }); },
  async applyForManager() {
    if (!this.data.applicationDialogOpen || this.data.applicationBusy) return;
    const purpose = this.data.applicationPurpose.trim();
    if (!this.data.organizationId || purpose.length < 4) return this.setData({ applicationError: '请填写至少 4 个字的管理用途。' });
    if (!this.data.feeAcknowledged) return this.setData({ applicationError: '请先确认已了解管理员功能可能需要付费。' });
    this.setData({ applicationBusy: true, applicationError: '' });
    try {
      await callCommand('identity', { command: 'identity.manager-application.submit', organizationId: this.data.organizationId, purpose, feeAcknowledged: true });
      this.setData({ applicationDialogOpen: false, applicationPurpose: '', feeAcknowledged: false, applicationStatus: '管理员申请待超级管理员审核' });
    } catch (error) { this.setData({ applicationError: error instanceof Error ? error.message : '申请提交失败，请稍后重试。' }); }
    finally { this.setData({ applicationBusy: false }); }
  },
});
