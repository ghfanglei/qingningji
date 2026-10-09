const time = (value: unknown) => typeof value === 'string' && Number.isFinite(Date.parse(value)) ? Date.parse(value) : -Infinity;

export function newestFirst<T>(items: readonly T[], primary: (item: T) => unknown, fallback?: (item: T) => unknown): T[] {
  return items.map((item, index) => {
    const main = time(primary(item));
    return { item, index, time: main === -Infinity && fallback ? time(fallback(item)) : main };
  }).sort((left, right) => right.time - left.time || left.index - right.index).map(({ item }) => item);
}
