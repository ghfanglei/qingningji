export async function apiCommand(command: string, input: Record<string, unknown>) {
  const response = await fetch(`/api/${command}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(input), credentials: 'include' });
  if (!response.ok) throw new Error('操作未完成，请刷新后重试。');
  return response.json();
}
