import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const view = await readFile(new URL('../pages/today/index.wxml', import.meta.url), 'utf8');
const source = await readFile(new URL('../pages/today/index.ts', import.meta.url), 'utf8');
const runtime = await readFile(new URL('../pages/today/index.js', import.meta.url), 'utf8');

test('starts foreground iBeacon discovery when the home page appears', () => {
  for (const script of [source, runtime]) {
    assert.match(script, /onShow/);
    assert.match(script, /attendance\.beacon-discovery-config/);
    assert.match(script, /beginBeaconDetection/);
    assert.match(script, /attendance\.resolve-beacon/);
  }
  assert.match(view, /正在寻找附近活动/);
  assert.doesNotMatch(view, />扫码参加活动</);
});

test('stops discovery when the home page is hidden or unloaded', () => {
  for (const script of [source, runtime]) {
    assert.match(script, /onHide[\s\S]*stopBeaconDetection/);
    assert.match(script, /onUnload[\s\S]*stopBeaconDetection/);
  }
});

test('keeps scanning as a secondary fallback', () => {
  assert.match(view, /备用扫码/);
  assert.match(view, /bindtap="scanActivityCode"/);
});

test('keeps the custom header clear of the WeChat menu capsule', () => {
  for (const script of [source, runtime]) {
    assert.match(script, /getMenuButtonBoundingClientRect/);
    assert.match(script, /headerTop/);
    assert.match(script, /headerRight/);
  }
  assert.match(view, /padding-top: \{\{headerTop\}\}px/);
  assert.match(view, /padding-right: \{\{headerRight\}\}px/);
});

test('uses one focused beacon panel and a compact secondary action row', () => {
  assert.match(view, /class="beacon-console/);
  assert.match(view, /class="secondary-actions"/);
  assert.match(view, /class="signal-orbit"/);
});

test('does not start an obsolete discovery request after the page is hidden', async () => {
  let pageDefinition;
  let resolveConfig;
  let discoveryStarts = 0;
  const configResponse = new Promise((resolve) => { resolveConfig = resolve; });
  vm.runInNewContext(runtime, {
    Page(definition) { pageDefinition = definition; },
    require(path) {
      if (path.endsWith('/beacon')) return {
        beginBeaconDetection() { discoveryStarts += 1; },
        stopBeaconDetection() {},
      };
      return { isActivityScanCancelled: () => false, resolveActivityLocator: () => undefined };
    },
    wx: { cloud: { callFunction: () => configResponse } },
    encodeURIComponent,
    Error,
  });
  const page = {
    ...pageDefinition,
    data: { ...pageDefinition.data },
    setData(update) { Object.assign(this.data, update); },
  };

  page.onShow();
  page.onHide();
  resolveConfig({ result: { uuids: ['UUID-A'] } });
  await new Promise((resolve) => setImmediate(resolve));

  assert.equal(discoveryStarts, 0);
});

test('invalidates the asynchronous Bluetooth startup chain when discovery stops', () => {
  const beaconRuntime = readFileSync(new URL('../services/beacon.js', import.meta.url), 'utf8');
  let openSuccess;
  let discoveryStarts = 0;
  const module = { exports: {} };
  vm.runInNewContext(beaconRuntime, {
    module,
    exports: module.exports,
    wx: {
      openBluetoothAdapter(options) { openSuccess = options.success; },
      startBeaconDiscovery() { discoveryStarts += 1; },
      offBeaconUpdate() {},
      stopBeaconDiscovery() {},
    },
  });
  module.exports.beginBeaconDetection(['UUID-A'], () => {}, () => {});
  module.exports.stopBeaconDetection();
  openSuccess();
  assert.equal(discoveryStarts, 0);
});

test('an obsolete start callback does not stop a newer discovery session', () => {
  const beaconRuntime = readFileSync(new URL('../services/beacon.js', import.meta.url), 'utf8');
  const openCallbacks = [];
  const startCallbacks = [];
  let stopCalls = 0;
  const module = { exports: {} };
  vm.runInNewContext(beaconRuntime, {
    module,
    exports: module.exports,
    wx: {
      openBluetoothAdapter(options) { openCallbacks.push(options.success); },
      startBeaconDiscovery(options) { startCallbacks.push(options.success); },
      onBeaconUpdate() {},
      offBeaconUpdate() {},
      stopBeaconDiscovery() { stopCalls += 1; },
    },
  });

  module.exports.beginBeaconDetection(['UUID-A'], () => {}, () => {});
  openCallbacks[0]();
  module.exports.stopBeaconDetection();
  const stopsAfterExplicitStop = stopCalls;
  module.exports.beginBeaconDetection(['UUID-A'], () => {}, () => {});
  openCallbacks[1]();
  startCallbacks[1]();
  startCallbacks[0]();

  assert.equal(stopCalls, stopsAfterExplicitStop);
});

test('can resolve a new beacon after hiding during an earlier resolution', async () => {
  let pageDefinition;
  let resolveFirstActivity;
  let resolveCalls = 0;
  const beaconCallbacks = [];
  const firstActivity = new Promise((resolve) => { resolveFirstActivity = resolve; });
  vm.runInNewContext(runtime, {
    Page(definition) { pageDefinition = definition; },
    require(path) {
      if (path.endsWith('/beacon')) return {
        beginBeaconDetection(_uuids, callback) { beaconCallbacks.push(callback); },
        stopBeaconDetection() {},
      };
      return { isActivityScanCancelled: () => false, resolveActivityLocator: () => undefined };
    },
    wx: { cloud: { callFunction({ data }) {
      if (data.command === 'attendance.beacon-discovery-config') return Promise.resolve({ result: { uuids: ['UUID-A'] } });
      resolveCalls += 1;
      return resolveCalls === 1 ? firstActivity : Promise.resolve({ result: { activityId: 'activity-2' } });
    } } },
    encodeURIComponent,
    Error,
  });
  const page = { ...pageDefinition, data: { ...pageDefinition.data }, setData(update) { Object.assign(this.data, update); } };
  const beacon = { uuid: 'UUID-A', major: 1, minor: 1 };

  page.onShow();
  await new Promise((resolve) => setImmediate(resolve));
  beaconCallbacks[0](beacon);
  await new Promise((resolve) => setImmediate(resolve));
  page.onHide();
  page.onShow();
  await new Promise((resolve) => setImmediate(resolve));
  beaconCallbacks[1](beacon);
  await new Promise((resolve) => setImmediate(resolve));
  resolveFirstActivity({ result: { activityId: 'activity-1' } });

  assert.equal(resolveCalls, 2);
});
