import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const appConfig = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
const homeConfig = JSON.parse(await readFile(new URL('../pages/today/index.json', import.meta.url), 'utf8'));
const view = await readFile(new URL('../pages/today/index.wxml', import.meta.url), 'utf8');
const source = await readFile(new URL('../pages/today/index.ts', import.meta.url), 'utf8');
const runtime = await readFile(new URL('../pages/today/index.js', import.meta.url), 'utf8');
const profileSource = await readFile(new URL('../pages/profile/index.ts', import.meta.url), 'utf8');
const profileView = await readFile(new URL('../pages/profile/index.wxml', import.meta.url), 'utf8');

test('keeps the home page focused on sign-in and leaves records and tasks in their tabs', () => {
  assert.equal(appConfig.pages[0], 'pages/today/index');
  assert.equal(homeConfig.usingComponents['identity-claim'], '/components/identity-claim/index');
  assert.match(view, /bindtap="goCheckin"/);
  assert.doesNotMatch(view, /bindtap="goTasks"/);
  assert.doesNotMatch(view, /组织 ID/);
  assert.match(view, /identity-claim/);
  assert.match(view, /<app-nav current="home"\/>/);
  assert.doesNotMatch(view, /currentTask/);
  assert.match(view, /<button class="primary" bindtap="goCheckin">签到<\/button>/);
  assert.doesNotMatch(view, /查看签到记录|查看签到任务/);
  assert.doesNotMatch(source, /task\.mine|loadTaskSummary/);
});

test('keeps the web login scanner under account actions', () => {
  assert.match(profileSource, /scanWebLogin/);
  assert.match(profileSource, /wx\.scanCode/);
  assert.match(profileSource, /identity\.confirm-web-login/);
  assert.match(profileView, /bindtap="scanWebLogin"/);
  assert.doesNotMatch(view, /scanWebLogin/);
  assert.doesNotMatch(source, /scanWebLogin/);
  assert.doesNotMatch(runtime, /scanWebLogin/);
});
