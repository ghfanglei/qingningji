import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('sign-in times use a deterministic Chinese mobile format, including the recorded second', async () => {
  process.env.TZ = 'Asia/Shanghai';
  const { formatLocalDateTime } = await import('../services/date-time.ts');
  assert.equal(formatLocalDateTime('2026-10-07T09:38:00Z'), '10月7日 17:38');
  assert.equal(formatLocalDateTime('2026-10-07T09:56:47Z', { seconds: true }), '10月7日 17:56:47');
  assert.equal(formatLocalDateTime('2026-10-07T09:38:00Z', { year: true }), '2026/10/07 17:38');
});

test('main mini program pages use app navigation without visible back buttons', () => {
  const app = JSON.parse(read('../app.json'));
  assert.equal(app.lazyCodeLoading, 'requiredComponents');
  assert.equal(app.usingComponents, undefined);
  for (const page of ['today', 'checkin', 'task-list', 'profile', 'task-submit', 'web-login', 'quick-interaction']) {
    const view = read(`../pages/${page}/index.wxml`);
    const pageConfig = JSON.parse(read(`../pages/${page}/index.json`));
    assert.match(view, /<app-nav\b/);
    assert.equal(pageConfig.usingComponents['app-nav'], '/components/app-nav/index');
    assert.doesNotMatch(view, />返回<\/button>/);
  }
  const navigation = read('../components/app-nav/index.wxml');
  for (const label of ['首页', '签到', '任务', '我的']) assert.match(navigation, new RegExp(label));
});

test('upload package excludes development tests and unused high-resolution assets', () => {
  const project = JSON.parse(read('../project.config.json'));
  assert.equal(project.setting.es6, false);
  assert.equal(project.setting.enhance, false);
  const ignoredFolders = project.packOptions.ignore
    .filter((item) => item.type === 'folder')
    .map((item) => item.value);
  assert.ok(ignoredFolders.includes('assets'));
  assert.ok(ignoredFolders.includes('test'));
});

test('home keeps account access in My and has no duplicate top-right account chip', () => {
  const home = read('../pages/today/index.wxml');
  assert.match(home, /<app-nav current="home"\/>/);
  assert.doesNotMatch(home, /profileLabel|bindtap="goProfile"/);
  assert.match(read('../pages/profile/index.wxml'), /我的账号/);
});

test('bottom navigation switches main pages without building a back stack', () => {
  let definition;
  const visited = [];
  vm.runInNewContext(read('../components/app-nav/index.js'), {
    exports: {}, Component(value) { definition = value; },
    wx: { reLaunch({ url }) { visited.push(url); } }, String,
  });
  const navigation = { data: { current: 'checkin' }, ...definition.methods };
  navigation.select({ currentTarget: { dataset: { destination: 'checkin' } } });
  navigation.select({ currentTarget: { dataset: { destination: 'tasks' } } });
  assert.deepEqual(visited, ['/pages/task-list/index']);
});

test('sign-in card reserves separate wrapping space for long place and instructions', () => {
  const view = read('../pages/checkin/index.wxml');
  const style = read('../pages/checkin/index.wxss');
  assert.match(view, /class="info-value"/);
  assert.match(style, /\.info-value\{[^}]*word-break:break-all/);
});
