export function checkinPublishBlockReason(input: {
  loading: boolean;
  approvedDeviceCount: number;
  groupCount: number;
}) {
  if (input.loading) return '正在读取人员群组和签到设备，请稍候。';
  if (!input.groupCount && !input.approvedDeviceCount) return '暂时无法发布：请先在人员管理中建立群组并加入人员，再到设备管理登记已审核的 iBeacon 设备。';
  if (!input.groupCount) return '暂时无法发布：请先在人员管理中建立群组并加入人员。';
  if (!input.approvedDeviceCount) return '暂时无法发布：请先在设备管理中登记 iBeacon，并等待审核通过。';
  return '';
}
