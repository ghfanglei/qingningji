import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const app = await readFile(new URL('../app.json', import.meta.url), 'utf8');
const view = await readFile(new URL('../pages/task-list/index.wxml', import.meta.url), 'utf8');
const script = await readFile(new URL('../pages/task-list/index.ts', import.meta.url), 'utf8');
const todayView = await readFile(new URL('../pages/today/index.wxml', import.meta.url), 'utf8');
const todayScript = await readFile(new URL('../pages/today/index.ts', import.meta.url), 'utf8');

test('member task list loads personal task status and links returned work back to submission', () => {
  assert.match(app, /pages\/task-list\/index/);
  assert.match(script, /callCommand\('task', \{ command: 'task\.mine' \}\)/);
  assert.match(script, /待评分/);
  assert.match(script, /需修改/);
  assert.match(script, /已评分/);
  assert.match(view, /修改后重新提交/);
  assert.match(view, /item\.name/);
  assert.match(view, /item\.dueAt/);
  assert.match(view, /item\.fileTypes/);
  assert.match(script, /pages\/task-submit\/index\?taskId=/);
  assert.match(todayView, /我的任务/);
  assert.match(todayScript, /pages\/task-list\/index/);
});
