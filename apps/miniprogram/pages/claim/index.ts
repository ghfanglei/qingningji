import { callCommand } from '../../services/cloud';

Page({
  data: { organizationId: '', name: '', memberNo: '', submitting: false, error: '' },
  onInput: function (event: WechatMiniprogram.Input) { this.setData({ [event.currentTarget.dataset.field]: event.detail.value }); },
  claim: async function () {
    const { organizationId, name, memberNo } = this.data;
    if (!organizationId || !name || !memberNo) return this.setData({ error: '请填写组织、姓名和成员编号。' });
    this.setData({ submitting: true, error: '' });
    try {
      await callCommand('identity', { command: 'claimMember', organizationId, name, memberNo });
      wx.reLaunch({ url: '/pages/today/index' });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error ?? '');
      const unavailable = /cloud function|function.*(not found|不存在)|network|网络|未部署/i.test(message);
      this.setData({ error: unavailable ? '认领服务尚未连接，请先部署 identity 云函数。' : '未匹配到成员档案，请先在管理端导入名册，并核对姓名和成员编号。' });
    }
    finally { this.setData({ submitting: false }); }
  },
});
