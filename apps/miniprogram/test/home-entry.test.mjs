import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const appConfig = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
const view = await readFile(new URL('../pages/today/index.wxml', import.meta.url), 'utf8');
const source = await readFile(new URL('../pages/today/index.ts', import.meta.url), 'utf8');
const runtime = await readFile(new URL('../pages/today/index.js', import.meta.url), 'utf8');

test('opens the neutral home page and detects nearby activities', () => {
  assert.equal(appConfig.pages[0], 'pages/today/index');
  assert.match(view, /正在寻找附近活动/);
  assert.match(view, /bindtap="confirmBeaconCheckIn"/);
  assert.doesNotMatch(view, /组织 ID|认领身份/);
});

test('keeps scanning as a fallback and routes valid codes to the activity page', () => {
  for (const script of [source, runtime]) {
    assert.match(script, /scanActivityCode/);
    assert.match(script, /wx\.scanCode/);
    assert.match(script, /resolveActivityLocator/);
    assert.match(script, /\/pages\/claim\/index\?organizationId=/);
  }
});
