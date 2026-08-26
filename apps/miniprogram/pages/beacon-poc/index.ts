import { beginBeaconDetection, stopBeaconDetection } from '../../services/beacon';

Page({
  data: { state: '未开始', detail: '到达场地后，点击开始检测。', uuid: '' },
  start() { this.setData({ state: '正在检测', detail: '正在前台寻找场地设备…' }); beginBeaconDetection(this.data.uuid ? [this.data.uuid] : [], (beacon) => this.setData({ state: '发现设备', detail: `${beacon.uuid} · ${beacon.major} / ${beacon.minor}` }), (detail) => this.setData({ state: '需要处理', detail })); },
  onUnload() { stopBeaconDetection(); },
});
