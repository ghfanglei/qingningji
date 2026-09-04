let beaconUpdateHandler: Parameters<typeof wx.onBeaconUpdate>[0] | undefined;
let discoveryGeneration = 0;
let discoveryRequested = false;

export function beginBeaconDetection(uuids: string[], onDetected: (beacon: WechatMiniprogram.BeaconInfo) => void, onError: (message: string) => void) {
  if (!uuids.length) {
    onError('当前没有可检测的签到设备。');
    return;
  }
  discoveryRequested = true;
  const generation = ++discoveryGeneration;
  wx.openBluetoothAdapter({
    success: () => {
      if (generation !== discoveryGeneration) return;
      wx.startBeaconDiscovery({
        uuids,
        success: () => {
          if (generation !== discoveryGeneration) {
            if (!discoveryRequested) wx.stopBeaconDiscovery({});
            return;
          }
          if (beaconUpdateHandler) wx.offBeaconUpdate(beaconUpdateHandler);
          beaconUpdateHandler = ({ beacons }) => {
            const nearest = [...beacons].sort((left, right) => (right.rssi ?? -999) - (left.rssi ?? -999))[0];
            if (nearest) onDetected(nearest);
          };
          wx.onBeaconUpdate(beaconUpdateHandler);
        },
        fail: () => { if (generation === discoveryGeneration) onError('无法开始检测，请确认蓝牙已打开。'); },
      });
    },
    fail: () => { if (generation === discoveryGeneration) onError('请打开蓝牙并允许使用蓝牙权限。'); },
  });
}

export function stopBeaconDetection() {
  discoveryRequested = false;
  discoveryGeneration += 1;
  if (beaconUpdateHandler) wx.offBeaconUpdate(beaconUpdateHandler);
  beaconUpdateHandler = undefined;
  wx.stopBeaconDiscovery({});
}
