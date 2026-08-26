export function beginBeaconDetection(uuids: string[], onDetected: (beacon: WechatMiniprogram.BeaconInfo) => void, onError: (message: string) => void) {
  wx.openBluetoothAdapter({
    success: () => wx.startBeaconDiscovery({ uuids, success: () => wx.onBeaconUpdate(({ beacons }) => { if (beacons[0]) onDetected(beacons[0]); }), fail: () => onError('无法开始检测，请确认蓝牙已打开。') }),
    fail: () => onError('请打开蓝牙并允许使用蓝牙权限。'),
  });
}

export function stopBeaconDetection() {
  wx.stopBeaconDiscovery({});
}
