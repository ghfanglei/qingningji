export function callCommand(name: string, data: Record<string, unknown>) {
  return wx.cloud.callFunction({ name, data });
}
