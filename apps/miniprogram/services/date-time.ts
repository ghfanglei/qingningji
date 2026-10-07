const twoDigits = (value: number) => String(value).padStart(2, '0');

export function formatLocalDateTime(value: unknown, options: { year?: boolean; seconds?: boolean } = {}) {
  const date = new Date(String(value ?? ''));
  if (Number.isNaN(date.getTime())) return '未设置';
  const day = options.year
    ? `${date.getFullYear()}/${twoDigits(date.getMonth() + 1)}/${twoDigits(date.getDate())}`
    : `${date.getMonth() + 1}月${date.getDate()}日`;
  const clock = `${twoDigits(date.getHours())}:${twoDigits(date.getMinutes())}`;
  return `${day} ${clock}${options.seconds ? `:${twoDigits(date.getSeconds())}` : ''}`;
}
