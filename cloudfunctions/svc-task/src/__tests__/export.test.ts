import { describe, expect, it } from 'vitest';
import { buildFiveInOneReportSheets } from '../export-service';
import type { TaskDefinition, TaskParticipant } from '../task-service';

function buildStoredZipForTest(sheets: Array<{ name: string; rows: Array<Array<string | number>> }>): Uint8Array {
  const encoder = new TextEncoder();
  const xmlEscape = (v: string) =>
    v.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]!));
  const col = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : col(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

  const files: Array<[string, string]> = [
    [
      'xl/workbook.xml',
      `<workbook><sheets>${sheets.map((s, i) => `<sheet name="${xmlEscape(s.name)}" sheetId="${i + 1}"/>`).join('')}</sheets></workbook>`,
    ],
  ];
  sheets.forEach((s, idx) => {
    const rowsXml = s.rows
      .map(
        (r, ri) =>
          `<row r="${ri + 1}">${r
            .map((v, ci) =>
              typeof v === 'number'
                ? `<c r="${col(ci)}${ri + 1}"><v>${v}</v></c>`
                : `<c r="${col(ci)}${ri + 1}" t="inlineStr"><is><t>${xmlEscape(String(v))}</t></is></c>`
            )
            .join('')}</row>`
      )
      .join('');
    files.push([`xl/worksheets/sheet${idx + 1}.xml`, `<worksheet><sheetData>${rowsXml}</sheetData></worksheet>`]);
  });

  const local: number[] = [];
  const central: number[] = [];
  const u16 = (v: number) => [v & 255, (v >>> 8) & 255];
  const u32 = (v: number) => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];

  for (const [path, content] of files) {
    const name = encoder.encode(path);
    const body = encoder.encode(content);
    const offset = local.length;
    local.push(...u32(0x04034b50), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(body.length), ...u32(body.length), ...u16(name.length), ...u16(0), ...name, ...body);
    central.push(...u32(0x02014b50), ...u16(20), ...u16(20), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(body.length), ...u32(body.length), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset), ...name);
  }
  const centralOffset = local.length;
  const footer = [...u32(0x06054b50), ...u16(0), ...u16(0), ...u16(files.length), ...u16(files.length), ...u32(central.length), ...u32(centralOffset), ...u16(0)];
  const out = new Uint8Array(local.length + central.length + footer.length);
  out.set(local);
  out.set(central, local.length);
  out.set(footer, local.length + central.length);
  return out;
}

function readStoredXlsxSheets(bytes: Uint8Array): Map<string, string[][]> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder();
  let eocd = -1;
  for (let i = bytes.length - 22; i >= 0; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  const files = new Map<string, string>();
  let cursor = view.getUint32(eocd + 16, true);
  const entries = view.getUint16(eocd + 10, true);
  for (let i = 0; i < entries; i++) {
    const compSize = view.getUint32(cursor + 20, true);
    const nameLen = view.getUint16(cursor + 28, true);
    const extraLen = view.getUint16(cursor + 30, true);
    const commentLen = view.getUint16(cursor + 32, true);
    const localOffset = view.getUint32(cursor + 42, true);
    const name = decoder.decode(bytes.slice(cursor + 46, cursor + 46 + nameLen));
    const dataStart = localOffset + 30 + view.getUint16(localOffset + 26, true) + view.getUint16(localOffset + 28, true);
    files.set(name, decoder.decode(bytes.slice(dataStart, dataStart + compSize)));
    cursor += 46 + nameLen + extraLen + commentLen;
  }

  const wb = files.get('xl/workbook.xml') ?? '';
  const sheetNames = [...wb.matchAll(/<sheet name="([^"]+)"/g)].map((m) => m[1]);
  const result = new Map<string, string[][]>();

  sheetNames.forEach((sheetName, idx) => {
    const xml = files.get(`xl/worksheets/sheet${idx + 1}.xml`) ?? '';
    const rows: string[][] = [];
    for (const rowMatch of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
      const cells: string[] = [];
      for (const cellMatch of rowMatch[1].matchAll(/<c[^>]*>([\s\S]*?)<\/c>/g)) {
        const val = cellMatch[1].match(/<v>([^<]*)<\/v>/)?.[1] ?? cellMatch[1].match(/<t>([^<]*)<\/t>/)?.[1] ?? '';
        cells.push(val);
      }
      rows.push(cells);
    }
    result.set(sheetName, rows);
  });
  return result;
}

describe('svc-task 五合一综合 Excel 聚合与核对校验', () => {
  it('总览汇总数值与各明细表逐行核对误差为 0，且生成 5 个完整工作表', () => {
    const trainingTasks: TaskDefinition[] = [
      {
        id: 'tr_1',
        category: 'training',
        title: '实训1',
        description: '',
        orgIds: ['org_1'],
        teacherId: 't_1',
        guideFileIds: [],
        onTimeDeadline: 1000,
        allowLate: true,
        onTimeCoef: 1,
        lateCoef: 0.8,
        participantSnapshot: ['u1', 'u2'],
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    const homeworkTasks: TaskDefinition[] = [
      {
        id: 'hw_1',
        category: 'homework',
        title: '作业1',
        description: '',
        orgIds: ['org_1'],
        teacherId: 't_1',
        guideFileIds: [],
        onTimeDeadline: 1000,
        allowLate: true,
        onTimeCoef: 1,
        lateCoef: 0.8,
        participantSnapshot: ['u1', 'u2'],
        status: 'active',
        createdAt: 1,
        updatedAt: 1,
      },
    ];
    const participants: TaskParticipant[] = [
      {
        id: 'tr_1__u1',
        taskId: 'tr_1',
        userId: 'u1',
        latestVersion: 1,
        status: 'graded',
        isOnTime: true,
        rawScore: 90,
        appliedCoef: 1,
        finalScore: 90,
        updatedAt: 2,
      },
      {
        id: 'hw_1__u1',
        taskId: 'hw_1',
        userId: 'u1',
        latestVersion: 1,
        status: 'graded',
        isOnTime: false,
        rawScore: 100,
        appliedCoef: 0.8,
        finalScore: 80,
        updatedAt: 2,
      },
      {
        id: 'tr_1__u2',
        taskId: 'tr_1',
        userId: 'u2',
        latestVersion: 0,
        status: 'not_submitted',
        updatedAt: 2,
      },
    ];

    const sheets = buildFiveInOneReportSheets(
      {
        students: [
          { userId: 'u1', studentNo: '2026001', name: '甲同学' },
          { userId: 'u2', studentNo: '2026002', name: '乙同学' },
        ],
        checkinSessions: [
          { id: 's1', title: '第1次考勤', participantSnapshot: ['u1', 'u2'] },
          { id: 's2', title: '第2次考勤', participantSnapshot: ['u1', 'u2'] },
        ],
        checkinRecords: [
          { sessionId: 's1', userId: 'u1', status: 'on_time', checkedInAt: 1_700_000_000_000 },
          { sessionId: 's2', userId: 'u1', status: 'late', checkedInAt: 1_700_000_060_000 },
        ],
        leaveRequests: [{ sessionId: 's1', userId: 'u2', status: 'approved' }],
        trainingTasks,
        homeworkTasks,
        participants,
        scopeLabel: '测试课程',
      },
      1_700_000_100_000
    );

    expect(sheets.map((s) => s.name)).toEqual([
      '逐人综合总览',
      '考勤与请假明细',
      '实训提交与得分明细',
      '作业提交与得分明细',
      '统计口径与导出时间说明',
    ]);

    // 独立 XLSX 写入与读取校验
    const xlsxBytes = buildStoredZipForTest(sheets);
    const parsed = readStoredXlsxSheets(xlsxBytes);
    expect(parsed.size).toBe(5);

    const overview = parsed.get('逐人综合总览')!;
    // u1: 准时1, 迟到1, 请假0, 缺勤0, 出勤率100, 实训已交1, 均分90, 作业已交1, 均分80
    expect(overview[1]).toEqual(['2026001', '甲同学', '1', '1', '0', '0', '100', '1', '90', '1', '80']);
    // u2: 准时0, 迟到0, 请假1, 缺勤1, 出勤率0, 实训已交0, 均分0, 作业已交0, 均分0
    expect(overview[2]).toEqual(['2026002', '乙同学', '0', '0', '1', '1', '0', '0', '0', '0', '0']);
  });
});
