export async function readXlsxRows(file: File): Promise<string[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const u16 = (offset: number) => view.getUint16(offset, true);
  const u32 = (offset: number) => view.getUint32(offset, true);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i -= 1) if (u32(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Invalid XLSX archive');
  const centralOffset = u32(eocd + 16); const entries = u16(eocd + 10); const decoder = new TextDecoder();
  const files = new Map<string, string>();
  let cursor = centralOffset;
  for (let n = 0; n < entries; n += 1) {
    if (u32(cursor) !== 0x02014b50) break;
    const method = u16(cursor + 10); const compressed = u32(cursor + 20); const nameLength = u16(cursor + 28); const extraLength = u16(cursor + 30); const commentLength = u16(cursor + 32); const localOffset = u32(cursor + 42);
    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength)); const localNameLength = u16(localOffset + 26); const localExtraLength = u16(localOffset + 28); const start = localOffset + 30 + localNameLength + localExtraLength; const payload = bytes.slice(start, start + compressed);
    const raw = method === 8 ? new Uint8Array(await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : payload;
    files.set(name, decoder.decode(raw)); cursor += 46 + nameLength + extraLength + commentLength;
  }
  const shared = (files.get('xl/sharedStrings.xml') || '').match(/<t[^>]*>([\s\S]*?)<\/t>/g)?.map((item) => item.replace(/<[^>]+>/g, '')) || [];
  const sheet = files.get('xl/worksheets/sheet1.xml') || ''; const rows: string[][] = [];
  for (const row of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) { const values: string[] = []; for (const cell of row[1].matchAll(/<c[^>]*?(?:r="([A-Z]+\d+)"[^>]*?)?(?:t="([^"]+)")?[^>]*>([\s\S]*?)<\/c>/g)) { const value = cell[3].match(/<v>([\s\S]*?)<\/v>/)?.[1] || cell[3].match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] || ''; values.push(cell[2] === 's' ? (shared[Number(value)] || '') : value); } if (values.length) rows.push(values); }
  return rows;
}
