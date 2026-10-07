export async function readRosterXlsx(file) {
  const bytes = new Uint8Array(await file.arrayBuffer()); const view = new DataView(bytes.buffer); const u16 = (n) => view.getUint16(n, true); const u32 = (n) => view.getUint32(n, true); let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) if (u32(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error('Invalid XLSX archive');
  const files = new Map(); const decoder = new TextDecoder(); let cursor = u32(eocd + 16); const entries = u16(eocd + 10);
  for (let n = 0; n < entries; n++) { if (u32(cursor) !== 0x02014b50) break; const method = u16(cursor + 10), compressed = u32(cursor + 20), nameLength = u16(cursor + 28), extraLength = u16(cursor + 30), commentLength = u16(cursor + 32), localOffset = u32(cursor + 42); const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength)); const start = localOffset + 30 + u16(localOffset + 26) + u16(localOffset + 28); const payload = bytes.slice(start, start + compressed); const raw = method === 8 ? new Uint8Array(await new Response(new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer()) : payload; files.set(name, decoder.decode(raw)); cursor += 46 + nameLength + extraLength + commentLength; }
  const shared = (files.get('xl/sharedStrings.xml') || '').match(/<t[^>]*>([\s\S]*?)<\/t>/g)?.map((item) => item.replace(/<[^>]+>/g, '')) || []; const sheet = files.get('xl/worksheets/sheet1.xml') || ''; const rows = [];
  const unescape = (value) => value.replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'");
  for (const row of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) { const values = []; for (const cell of row[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) { const type = cell[1].match(/\bt="([^"]+)"/)?.[1] || ''; const value = cell[2].match(/<v>([\s\S]*?)<\/v>/)?.[1] || cell[2].match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] || ''; values.push(unescape(type === 's' ? (shared[Number(value)] || '') : value)); } if (values.length) rows.push(values); }
  return rows;
}
