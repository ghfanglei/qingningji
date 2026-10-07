import type { RosterImportRow } from './member-workspace.js';

export function rosterRows(rows: string[][]): RosterImportRow[] {
  if (rows.length < 2) throw new Error('文件中没有可导入的人员。');
  const header = rows[0].map((value) => value.trim().replace(/^\uFEFF/, ''));
  const find = (...names: string[]) => header.findIndex((value) => names.includes(value));
  const nameIndex = find('姓名'); const numberIndex = find('成员编号', '学号', '工号');
  const typeIndex = find('身份', '人员类型'); const groupIndex = find('群组', '所属群组', '班级');
  if (nameIndex < 0 || numberIndex < 0) throw new Error('文件必须包含“姓名”和“成员编号”列。');
  return rows.slice(1).filter((row) => row.some((part) => part.trim())).map((row, index) => {
    const rawType = typeIndex < 0 ? '' : (row[typeIndex] ?? '').trim();
    const personType = rawType === '学生' || rawType === 'student' ? 'student' : rawType === '员工' || rawType === 'employee' ? 'employee' : rawType === '' ? 'unspecified' : undefined;
    if (!personType) throw new Error(`第 ${index + 2} 行身份应填写“学生”或“员工”。`);
    const name = (row[nameIndex] ?? '').trim(); const memberNo = (row[numberIndex] ?? '').trim();
    if (!name || !memberNo) throw new Error(`第 ${index + 2} 行缺少姓名或成员编号。`);
    return { name, memberNo, personType, groups: groupIndex < 0 ? [] : (row[groupIndex] ?? '').split(/[；;、]/).map((part) => part.trim()).filter(Boolean) };
  });
}
