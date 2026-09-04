import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFile, stat } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const webDirectory = fileURLToPath(new URL('..', import.meta.url));

test('builds a deployable Web application shell with shared assets and clear navigation', async () => {
  const result = spawnSync('npm', ['run', 'build'], { cwd: webDirectory, encoding: 'utf8', shell: true });
  assert.equal(result.status, 0, result.stderr || result.stdout);

  const html = await readFile(new URL('../dist/index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../dist/src/App.js', import.meta.url), 'utf8');
  const routes = await readFile(new URL('../dist/src/routes.js', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../dist/src/styles.css', import.meta.url), 'utf8');
  await stat(new URL('../dist/assets/logo-qingningji-v1.png', import.meta.url));

  assert.match(html, /src\/main\.js/);
  assert.doesNotMatch(html, /src\/main\.ts/);
  assert.match(routes, /活动管理/);
  assert.match(app, /退出登录/);
  assert.match(app, /data-edit-activity/);
  assert.match(app, /data-edit-task/);
  assert.match(app, /member-file/);
  assert.match(app, /data-export/);
  assert.match(app, /maxFileSizeMb/);
  assert.match(app, /data-bind-device/);
  assert.match(app, /device-binding/);
  assert.match(app, /field\('iBeacon UUID', 'uuid'/);
  assert.match(app, /field\('Major', 'major'/);
  assert.match(app, /field\('Minor', 'minor'/);
  assert.match(app, /iBeacon 标识/);
  assert.match(app, /data-view-submissions/);
  assert.match(app, /data-save-submission/);
  assert.match(app, /member-search/);
  assert.match(app, /member-row/);
  assert.match(styles, /@media\(max-width:720px\)/);
});
