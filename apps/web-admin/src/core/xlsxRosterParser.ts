export interface ParsedRosterRow {
  studentNo: string;
  name: string;
  orgName: string;
}

/**
 * 从 legacy-v1 移植的纯前端 XLSX 解析器（零第三方依赖，基于 DataView + DecompressionStream）。
 */
export async function readRosterXlsx(file: Blob): Promise<string[][]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);
  const u16 = (n: number) => view.getUint16(n, true);
  const u32 = (n: number) => view.getUint32(n, true);

  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (u32(i) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) {
    throw new Error('无效的 XLSX 文件格式');
  }

  const files = new Map<string, string>();
  const decoder = new TextDecoder();
  let cursor = u32(eocd + 16);
  const entries = u16(eocd + 10);

  for (let n = 0; n < entries; n++) {
    if (u32(cursor) !== 0x02014b50) break;
    const method = u16(cursor + 10);
    const compressed = u32(cursor + 20);
    const nameLength = u16(cursor + 28);
    const extraLength = u16(cursor + 30);
    const commentLength = u16(cursor + 32);
    const localOffset = u32(cursor + 42);

    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLength));
    const start = localOffset + 30 + u16(localOffset + 26) + u16(localOffset + 28);
    const payload = bytes.slice(start, start + compressed);

    const raw =
      method === 8
        ? new Uint8Array(
            await new Response(
              new Blob([payload]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
            ).arrayBuffer()
          )
        : payload;

    files.set(name, decoder.decode(raw));
    cursor += 46 + nameLength + extraLength + commentLength;
  }

  const shared =
    (files.get('xl/sharedStrings.xml') || '')
      .match(/<t[^>]*>([\s\S]*?)<\/t>/g)
      ?.map((item) => item.replace(/<[^>]+>/g, '')) || [];
  const sheet = files.get('xl/worksheets/sheet1.xml') || '';
  const rows: string[][] = [];

  const unescapeXml = (value: string) =>
    value
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&apos;/g, "'");

  for (const row of sheet.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
    const values: string[] = [];
    for (const cell of row[1].matchAll(/<c([^>]*)>([\s\S]*?)<\/c>/g)) {
      const type = cell[1].match(/\bt="([^"]+)"/)?.[1] || '';
      const value =
        cell[2].match(/<v>([\s\S]*?)<\/v>/)?.[1] ||
        cell[2].match(/<t[^>]*>([\s\S]*?)<\/t>/)?.[1] ||
        '';
      values.push(unescapeXml(type === 's' ? shared[Number(value)] || '' : value));
    }
    if (values.some((v) => v.trim().length > 0)) {
      rows.push(values);
    }
  }

  return rows;
}

/**
 * 将二维表格行转换为标准名册结构（自动跳过表头：学号 / 姓名 / 班级或组织名）。
 */
export function parseRosterRows(rawRows: string[][]): ParsedRosterRow[] {
  if (rawRows.length === 0) return [];
  const firstRow = rawRows[0].map((c) => c.trim());
  const hasHeader =
    firstRow.some((c) => c.includes('学号')) || firstRow.some((c) => c.includes('姓名'));
  const dataRows = hasHeader ? rawRows.slice(1) : rawRows;

  return dataRows
    .map((cols) => ({
      studentNo: String(cols[0] ?? '').trim(),
      name: String(cols[1] ?? '').trim(),
      orgName: String(cols[2] ?? '').trim(),
    }))
    .filter((row) => row.studentNo || row.name || row.orgName);
}

// --- 标准 Excel 名册模板生成（STORE 无压缩 ZIP，兼容 Excel / WPS / readRosterXlsx） ---

function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) {
    crc ^= bytes[i];
    for (let j = 0; j < 8; j++) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildStoredZip(entries: Array<{ name: string; content: string }>): Blob {
  const encoder = new TextEncoder();
  const localChunks: Uint8Array[] = [];
  const centralChunks: Uint8Array[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBytes = encoder.encode(entry.name);
    const dataBytes = encoder.encode(entry.content);
    const crc = crc32(dataBytes);

    const local = new Uint8Array(30 + nameBytes.length);
    const lv = new DataView(local.buffer);
    lv.setUint32(0, 0x04034b50, true);
    lv.setUint16(4, 20, true);
    lv.setUint16(6, 0x0800, true); // UTF-8
    lv.setUint16(8, 0, true); // STORE
    lv.setUint32(14, crc, true);
    lv.setUint32(18, dataBytes.length, true);
    lv.setUint32(22, dataBytes.length, true);
    lv.setUint16(26, nameBytes.length, true);
    local.set(nameBytes, 30);

    localChunks.push(local, dataBytes);

    const central = new Uint8Array(46 + nameBytes.length);
    const cv = new DataView(central.buffer);
    cv.setUint32(0, 0x02014b50, true);
    cv.setUint16(4, 20, true);
    cv.setUint16(6, 20, true);
    cv.setUint16(8, 0x0800, true);
    cv.setUint16(10, 0, true);
    cv.setUint32(16, crc, true);
    cv.setUint32(20, dataBytes.length, true);
    cv.setUint32(24, dataBytes.length, true);
    cv.setUint16(28, nameBytes.length, true);
    cv.setUint32(42, offset, true);
    central.set(nameBytes, 46);

    centralChunks.push(central);
    offset += local.length + dataBytes.length;
  }

  const centralSize = centralChunks.reduce((acc, c) => acc + c.length, 0);
  const eocd = new Uint8Array(22);
  const ev = new DataView(eocd.buffer);
  ev.setUint32(0, 0x06054b50, true);
  ev.setUint16(8, entries.length, true);
  ev.setUint16(10, entries.length, true);
  ev.setUint32(12, centralSize, true);
  ev.setUint32(16, offset, true);

  return new Blob([...localChunks, ...centralChunks, eocd] as BlobPart[], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
}

/**
 * 生成标准名册导入模板（学号、姓名、班级/组织名）。
 */
export function buildRosterTemplateXlsx(): Blob {
  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>
  <Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>
</Relationships>`;

  const workbook = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">
  <sheets><sheet name="名册模板" sheetId="1" r:id="rId1"/></sheets>
</workbook>`;

  const wbRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>
</Relationships>`;

  const sheet1 = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
  <sheetData>
    <row r="1">
      <c r="A1" t="inlineStr"><is><t>学号</t></is></c>
      <c r="B1" t="inlineStr"><is><t>姓名</t></is></c>
      <c r="C1" t="inlineStr"><is><t>班级/组织名</t></is></c>
    </row>
  </sheetData>
</worksheet>`;

  return buildStoredZip([
    { name: '[Content_Types].xml', content: contentTypes },
    { name: '_rels/.rels', content: rootRels },
    { name: 'xl/workbook.xml', content: workbook },
    { name: 'xl/_rels/workbook.xml.rels', content: wbRels },
    { name: 'xl/worksheets/sheet1.xml', content: sheet1 },
  ]);
}
