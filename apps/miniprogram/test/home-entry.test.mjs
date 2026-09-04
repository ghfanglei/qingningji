import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const appConfig = JSON.parse(await readFile(new URL('../app.json', import.meta.url), 'utf8'));
const view = await readFile(new URL('../pages/today/index.wxml', import.meta.url), 'utf8');
const source = await readFile(new URL('../pages/today/index.ts', import.meta.url), 'utf8');
const runtime = await readFile(new URL('../pages/today/index.js', import.meta.url), 'utf8');

test('opens the neutral home page before asking a user to join an activity', () => {
  assert.equal(appConfig.pages[0], 'pages/today/index');
  assert.match(view, /扫码参加活动/);
  assert.match(view, /bindtap="goActivityEntry"/);
  assert.doesNotMatch(view, /组织 ID|认领身份/);
});

test('scans from the home activity action and routes valid codes to the activity page', () => {
  for (const script of [source, runtime]) {
    assert.match(script, /goActivityEntry/);
    assert.match(script, /wx\.scanCode/);
    assert.match(script, /resolveActivityLocator/);
    assert.match(script, /\/pages\/claim\/index\?organizationId=/);
  }
});
