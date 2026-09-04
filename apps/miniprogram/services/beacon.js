var beaconUpdateHandler;
var discoveryGeneration = 0;
var discoveryRequested = false;

function beginBeaconDetection(uuids, onDetected, onError) {
  if (!uuids.length) {
    onError('当前没有可检测的签到设备。');
    return;
  }
  discoveryRequested = true;
  var generation = ++discoveryGeneration;
  wx.openBluetoothAdapter({
    success: function () {
      if (generation !== discoveryGeneration) return;
      wx.startBeaconDiscovery({
        uuids: uuids,
        success: function () {
          if (generation !== discoveryGeneration) {
            if (!discoveryRequested) wx.stopBeaconDiscovery({});
            return;
          }
          if (beaconUpdateHandler) wx.offBeaconUpdate(beaconUpdateHandler);
          beaconUpdateHandler = function (result) {
            var nearest = (result.beacons || []).slice().sort(function (left, right) {
              return (right.rssi == null ? -999 : right.rssi) - (left.rssi == null ? -999 : left.rssi);
            })[0];
            if (nearest) onDetected(nearest);
          };
          wx.onBeaconUpdate(beaconUpdateHandler);
        },
        fail: function () { if (generation === discoveryGeneration) onError('无法开始检测，请确认蓝牙已打开。'); }
      });
    },
    fail: function () { if (generation === discoveryGeneration) onError('请打开蓝牙并允许使用蓝牙权限。'); }
  });
}

function stopBeaconDetection() {
  discoveryRequested = false;
  discoveryGeneration += 1;
  if (beaconUpdateHandler) wx.offBeaconUpdate(beaconUpdateHandler);
  beaconUpdateHandler = undefined;
  wx.stopBeaconDiscovery({});
}

module.exports = { beginBeaconDetection: beginBeaconDetection, stopBeaconDetection: stopBeaconDetection };
