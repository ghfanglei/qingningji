import { readFileSync } from 'node:fs';
import { parseExcelHtmlRoster } from '../apps/web-admin/src/services/roster-html.ts';
import { rosterRows } from '../apps/web-admin/src/services/roster-rows.ts';

const source = process.argv[2];
if (!source) throw new Error('Provide the real roster file path.');
const expected = rosterRows(parseExcelHtmlRoster(readFileSync(source, 'utf8')));
const input = await new Promise((resolve) => {
  let value = '';
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (chunk) => { value += chunk; });
  process.stdin.on('end', () => resolve(value));
});
const records = JSON.parse(input).data.results[0];
if (!Array.isArray(records)) throw new Error('CloudBase readback was not a record list.');
const actual = new Map(records.map((row) => [String(row.memberNo), row]));
const missing = expected.filter((row) => !actual.has(row.memberNo));
const wrongName = expected.filter((row) => actual.has(row.memberNo) && actual.get(row.memberNo).name !== row.name);
const wrongType = expected.filter((row) => actual.has(row.memberNo) && actual.get(row.memberNo).personType !== row.personType);
const missingGroups = expected.filter((row) => actual.has(row.memberNo) && !row.groups.every((group) => actual.get(row.memberNo).groups?.includes(group)));
const summary = {
  sourceRows: expected.length,
  databaseRows: records.length,
  uniqueSourceNumbers: new Set(expected.map((row) => row.memberNo)).size,
  missing: missing.length,
  wrongName: wrongName.length,
  wrongType: wrongType.length,
  missingGroups: missingGroups.length,
};
process.stdout.write(`${JSON.stringify(summary)}\n`);
if (summary.sourceRows !== summary.databaseRows || summary.uniqueSourceNumbers !== summary.sourceRows || missing.length || wrongName.length || wrongType.length || missingGroups.length) process.exitCode = 1;
