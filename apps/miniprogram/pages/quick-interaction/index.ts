import { callCommand } from '../../services/cloud';

Page({
  data: { memberName: '请选择或随机一位成员', level: '', saved: false },
  selectLevel(event: WechatMiniprogram.TouchEvent) { this.setData({ level: event.currentTarget.dataset.level }); },
  async save() { if (!this.data.level) return; await callCommand('interaction', { command: 'recordDirect', level: this.data.level }); this.setData({ saved: true }); },
});
