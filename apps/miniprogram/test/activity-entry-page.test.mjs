import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const view = await readFile(new URL('../pages/claim/index.wxml', import.meta.url), 'utf8');
const script = await readFile(new URL('../pages/claim/index.ts', import.meta.url), 'utf8');
const runtimeScript = await readFile(new URL('../pages/claim/index.js', import.meta.url), 'utf8');

test('does not ask a participant to enter an organization id', () => {
  assert.doesNotMatch(view, /data-field="organizationId"|placeholder="[^"]*组织 ID/);
  assert.match(view, /扫描活动码/);
  assert.match(view, /bindtap="scanActivityCode"/);
  assert.match(script, /wx\.scanCode/);
  assert.match(runtimeScript, /wx\.scanCode/);
});

test('loads the public activity context and renders fields selected by the server mode', () => {
  assert.match(script, /resolveActivityLocator/);
  assert.match(script, /command: 'attendance\.entry-context'/);
  assert.match(script, /entryPresentationFor\(activity\.entryMode\)/);
  assert.match(runtimeScript, /entryPresentationFor\(activity\.entryMode\)/);
  assert.match(view, /activity\.name/);
  assert.match(view, /wx:for="\{\{fields\}\}"/);
  assert.match(view, /item\.label/);
});

test('submits the activity locator and user fields through one trusted attendance command', () => {
  assert.match(script, /command: 'attendance\.check-in'/);
  assert.match(script, /organizationId: locator\.organizationId/);
  assert.match(script, /activityId: locator\.activityId/);
  assert.match(script, /name: this\.data\.name/);
  assert.match(script, /unit: this\.data\.unit/);
  assert.match(script, /memberNo: this\.data\.memberNo/);
  assert.match(script, /uuid: beacon\.uuid/);
  assert.match(script, /major: beacon\.major/);
  assert.match(script, /minor: beacon\.minor/);
  assert.match(runtimeScript, /command: 'attendance\.check-in'/);
  assert.match(runtimeScript, /memberNo: this\.data\.memberNo/);
  assert.match(runtimeScript, /uuid: beacon\.uuid/);
});

test('requires a nearby iBeacon signal even when a QR code locates the activity', () => {
  assert.match(script, /resolveBeaconProof/);
  assert.match(script, /请靠近签到设备/);
  assert.match(runtimeScript, /请靠近签到设备/);
  assert.match(view, /现场签到设备/);
});
