import { callCommand } from '../../services/cloud';

Page({
  data: { organizationId: '', name: '', memberNo: '', submitting: false, error: '' },
  onInput: function (event: WechatMiniprogram.Input) { this.setData({ [event.currentTarget.dataset.field]: event.detail.value }); },
  claim: async function () {
    const { organizationId, name, memberNo } = this.data;
    if (!organizationId || !name || !memberNo) return this.setData({ error: '请填写组织、姓名和成员编号。' });
    this.setData({ submitting: true, error: '' });
    try { await callCommand('identity', { command: 'claimMember', organizationId, name, memberNo }); wx.reLaunch({ url: '/pages/today/index' }); }
    catch { this.setData({ error: '未匹配到成员档案，请核对姓名和成员编号后申请更正。' }); }
    finally { this.setData({ submitting: false }); }
  },
});
