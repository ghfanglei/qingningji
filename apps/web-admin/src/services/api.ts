export async function apiCommand(command: string, input: Record<string, unknown>) {
  const response = await fetch(`/api/${command}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), credentials: 'include' });
  const value = await response.json();
  if (!response.ok) throw new Error(typeof value?.error === 'string' ? value.error : '操作未完成，请刷新后重试。');
  return value;
}

/** 真实网关不可用时由页面继续使用本地预览数据，不吞掉可观测的调用入口。 */
export async function tryApiCommand<T = unknown>(command: string, input: Record<string, unknown>): Promise<T | undefined> {
  try { return await apiCommand(command, input) as T; } catch { return undefined; }
}
