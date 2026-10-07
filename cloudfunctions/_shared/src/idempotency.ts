export function runIdempotent<T>(store: Map<string, T>, key: string, action: () => T): T {
  const existing = store.get(key);
  if (existing !== undefined) return existing;
  const result = action();
  store.set(key, result);
  return result;
}
