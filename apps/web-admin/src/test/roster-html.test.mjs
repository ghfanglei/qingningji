import assert from 'node:assert/strict';
import test from 'node:test';

import { parseExcelHtmlRoster, readExcelHtmlRoster } from '../services/roster-html.ts';
import { rosterRows } from '../services/roster-rows.ts';

const gradingSheet = `<html><table>
  <tr><td>开课学期：</td><td>2026-2027-1</td><td>班级<span style="display:none">：</span></td><td>自动化[2503-2504]班</td></tr>
  <tr><td rowspan="3">序号</td><td rowspan="3">学号</td><td rowspan="3">姓名</td><td>理论成绩</td></tr>
  <tr><td>平时成绩</td></tr><tr><td>考试成绩</td></tr>
  <tr><td>1</td><td>2505020301</td><td>张三</td><td>90</td></tr>
  <tr><td>2</td><td>2505020302</td><td>李四</td><td>80</td></tr>
  <tr><td>应考人数</td><td>2</td><td></td></tr>
</table></html>`;

test('extracts student identities and class from Excel HTML grading sheets', () => {
  assert.deepEqual(parseExcelHtmlRoster(gradingSheet), [
    ['姓名', '学号', '身份', '群组'],
    ['张三', '2505020301', '学生', '自动化[2503-2504]班'],
    ['李四', '2505020302', '学生', '自动化[2503-2504]班'],
  ]);
  assert.deepEqual(rosterRows(parseExcelHtmlRoster(gradingSheet))[0], {
    name: '张三', memberNo: '2505020301', personType: 'student', groups: ['自动化[2503-2504]班'],
  });
});

test('reads UTF-8 Excel HTML .xls files without importing grade columns', async () => {
  const file = new File([gradingSheet], '学生登分册.xls', { type: 'application/vnd.ms-excel' });
  assert.equal((await readExcelHtmlRoster(file)).length, 3);
});

test('rejects unrelated .xls files with a clear error', () => {
  assert.throws(() => parseExcelHtmlRoster('not a workbook'), /不是可识别的 Excel 网页表格/);
});

test('does not silently import students without a class group', () => {
  assert.throws(() => parseExcelHtmlRoster(gradingSheet.replace('自动化[2503-2504]班', '')), /未找到班级名称/);
});

test('maps a class column in ordinary roster files to the group field', () => {
  assert.deepEqual(rosterRows([['姓名', '学号', '班级'], ['张三', '2505020301', '自动化[2503-2504]班']])[0].groups, ['自动化[2503-2504]班']);
});
