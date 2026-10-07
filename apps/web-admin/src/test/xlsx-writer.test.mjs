import assert from 'node:assert/strict';
import test from 'node:test';
import { writeXlsx } from '../xlsx-writer.ts';
import { readXlsxRows } from '../services/roster-xlsx.ts';

test('writes a readable multi-sheet Excel workbook with literal user text', async () => {
  const bytes = writeXlsx([{ name: '逐人汇总', rows: [['姓名', '最终分'], ['=测试', 0]] }, { name: '任务明细', rows: [['任务'], ['资料提交']] }]);
  assert.equal(new DataView(bytes.buffer).getUint32(0, true), 0x04034b50);
  const rows = await readXlsxRows(new File([bytes], 'report.xlsx'));
  assert.deepEqual(rows, [['姓名', '最终分'], ['=测试', '0']]);
  const body = new TextDecoder().decode(bytes);
  assert.match(body, /name="任务明细"/);
  assert.match(body, /<c r="A2" s="0" t="inlineStr"><is><t xml:space="preserve">=测试<\/t>/);
});
