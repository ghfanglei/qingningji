import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const preview = await readFile(new URL('../preview-v2.html', import.meta.url), 'utf8');

test('unified management preview includes an account menu and a logout path', () => {
  assert.match(preview, /profileButton/);
  assert.match(preview, /profileModal/);
  assert.match(preview, /退出登录/);
  assert.match(preview, /login-preview\.html/);
});

test('preview gives every page a consistent content gap and keeps navigation usable on phones', () => {
  assert.match(preview, /\.top\{[^}]*margin-bottom:32px/);
  assert.match(preview, /@media\(max-width:720px\)[\s\S]*\.side\{display:block/);
  assert.match(preview, /\.nav\{display:flex/);
});

test('preview renders navigation from an extensible module registry', () => {
  assert.match(preview, /const moduleRegistry = \[/);
  assert.match(preview, /function renderNavigation\(/);
  assert.match(preview, /function addPreviewModule\(/);
  assert.match(preview, /permission:/);
});

test('member module exposes an interactive roster import preview', () => {
  assert.match(preview, /rosterImportModal/);
  assert.match(preview, /预检名册/);
  assert.match(preview, /确认导入/);
  assert.match(preview, /姓名,成员编号/);
  assert.match(preview, /青柠集成员名册导入模板\.xlsx/);
  assert.match(preview, /下载 Excel 模板/);
});

test('member module presents time-bound group relationships beside the roster', () => {
  assert.match(preview, /成员名册/);
  assert.match(preview, /群组关系/);
  assert.match(preview, /有效期/);
  assert.match(preview, /添加成员到群组/);
});
