function cellText(value: string): string {
  return value
    .replace(/<span\b[^>]*display\s*:\s*none[^>]*>[\s\S]*?<\/span>/gi, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&#(x[0-9a-f]+|\d+);/gi, (_, code: string) => String.fromCodePoint(code[0].toLowerCase() === 'x' ? Number.parseInt(code.slice(1), 16) : Number(code)))
    .replace(/&(?:nbsp|amp|lt|gt|quot|apos);/gi, (entity) => ({ '&nbsp;': ' ', '&amp;': '&', '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'" }[entity.toLowerCase()] || entity))
    .replace(/\u00a0|\u3000/g, ' ')
    .trim();
}

export function parseExcelHtmlRoster(html: string): string[][] {
  if (!/<html\b/i.test(html) || !/<table\b/i.test(html)) throw new Error('该 .xls 文件不是可识别的 Excel 网页表格。');
  const rows = [...html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)].map((match) =>
    [...match[1].matchAll(/<t[dh]\b[^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((cell) => cellText(cell[1])),
  );
  const headerIndex = rows.findIndex((row) => row.includes('学号') && row.includes('姓名'));
  if (headerIndex < 0) throw new Error('未找到“学号、姓名”表头，无法导入人员。');
  const header = rows[headerIndex];
  const numberIndex = header.indexOf('学号');
  const nameIndex = header.indexOf('姓名');
  const classRow = rows.slice(0, headerIndex).find((row) => row.some((cell) => cell.replace(/[\s：:]/g, '') === '班级'));
  const classIndex = classRow?.findIndex((cell) => cell.replace(/[\s：:]/g, '') === '班级') ?? -1;
  const className = classIndex >= 0 ? classRow?.[classIndex + 1]?.trim() || '' : '';
  if (!className) throw new Error('未找到班级名称，未导入人员。请检查登分册顶部的“班级”信息。');
  const people = rows.slice(headerIndex + 1).filter((row) => /^\d+$/.test(row[0] || '') && row[numberIndex] && row[nameIndex]);
  if (!people.length) throw new Error('表格中未找到有效的学号和姓名。');
  return [['姓名', '学号', '身份', '群组'], ...people.map((row) => [row[nameIndex], row[numberIndex], '学生', className])];
}

export async function readExcelHtmlRoster(file: File): Promise<string[][]> {
  const bytes = await file.arrayBuffer();
  let html: string;
  try { html = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { html = new TextDecoder('gb18030').decode(bytes); }
  return parseExcelHtmlRoster(html);
}
