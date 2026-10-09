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
  const app = await readFile(new URL('../dist/src/main.js', import.meta.url), 'utf8');
  const checkin = await readFile(new URL('../dist/src/CheckinApp.js', import.meta.url), 'utf8');
  const members = await readFile(new URL('../dist/src/MemberApp.js', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../dist/src/styles.css', import.meta.url), 'utf8');
  await stat(new URL('../dist/assets/logo-qingningji-v1.png', import.meta.url));

  assert.match(html, /src\/main\.js/);
  assert.doesNotMatch(html, /src\/main\.ts/);
  assert.match(app, /#\/checkin/);
  assert.match(checkin, /登记 iBeacon 设备/);
  assert.match(checkin, /发布签到任务/);
  assert.match(checkin, /签到地点/);
  assert.match(checkin, /session-roster/);
  assert.doesNotMatch(checkin, /id="checkin-new"[^>]*disabled/);
  assert.match(checkin, /publishHint/);
  assert.match(members, /在册人员/);
  assert.doesNotMatch(members, /学生与员工/);
  assert.match(styles, /@media\(max-width:720px\)/);
});
