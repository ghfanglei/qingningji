import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { formatLocalDateTime } from '../services/date-time.ts';

const home = readFileSync(new URL('../pages/today/index.wxml', import.meta.url), 'utf8');
const profile = readFileSync(new URL('../pages/profile/index.wxml', import.meta.url), 'utf8');
const pages = JSON.parse(readFileSync(new URL('../app.json', import.meta.url), 'utf8')).pages;
const runtime = readFileSync(new URL('../pages/checkin/index.js', import.meta.url), 'utf8');

test('home opens check-in and account keeps web login, without legacy attendance routes', () => {
  assert.ok(pages.includes('pages/checkin/index'));
  assert.ok(!pages.includes('pages/claim/index'));
  assert.match(home, /bindtap="goCheckin"/);
  assert.match(profile, /bindtap="scanWebLogin"/);
  assert.doesNotMatch(home, /活动签到扫码|正在寻找附近活动/);
});

test('mini program scans the assigned beacon and submits through the trusted identity command', async () => {
  let definition;
  let onUpdate;
  const calls = [];
  const assigned = { id: 'session-1', name: '上午签到', startsAt: '2026-01-01T00:00:00Z', onTimeUntil: '2099-01-01T00:00:00Z', closesAt: '2099-01-02T00:00:00Z', device: { uuid: 'a1b2c3d4-1111-2222-3333-444455556666', major: 12, minor: 34 }, record: null };
  const completed = { ...assigned, id: 'session-0', startsAt: '2025-12-31T00:00:00Z', record: { status: 'on_time', checkedAt: '2026-01-01T01:00:00Z' } };
  vm.runInNewContext(runtime, {
    exports: {},
    Page(value) { definition = value; },
    require(path) { if (path.includes('date-time')) return { formatLocalDateTime }; return { callCommand: async (_name, input) => { calls.push(input); return { result: input.command === 'checkin.mine' ? [completed, assigned] : { status: 'on_time' } }; } }; },
    wx: {
      openBluetoothAdapter({ success }) { success(); },
      startBeaconDiscovery({ success }) { onUpdate?.({ beacons: [{ uuid: assigned.device.uuid, major: 12, minor: 34, rssi: -54 }] }); success(); },
      onBeaconUpdate(callback) { onUpdate = callback; },
      offBeaconUpdate() {},
      stopBeaconDiscovery() {},
    },
    setTimeout() { return 1; }, clearTimeout() {}, Date, Number, String, Promise, Error,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.load();
  assert.equal(page.data.items[0].id, 'session-1', 'a task that can be checked in should appear before completed tasks');
  await page.beginCheckin({ currentTarget: { dataset: { id: 'session-1' } } });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(calls[1].command, 'checkin.submit');
  assert.equal(calls[1].sessionId, 'session-1');
  assert.equal(calls[1].minor, 34);
});

test('check-in list refreshes when a task is published while the page stays open', async () => {
  let definition;
  let published = [];
  let timer;
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require(path) { if (path.includes('date-time')) return { formatLocalDateTime }; return { callCommand: async () => ({ result: published }) }; },
    wx: { stopBeaconDiscovery() {}, offBeaconUpdate() {} },
    setTimeout(callback, delay) { timer = { callback, delay }; return 1; }, clearTimeout() { timer = undefined; },
    Date, Number, String, Promise, Error,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  page.onShow();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.data.items.length, 0);
  published = [{ id: 'new-session', name: '刚发布的签到', startsAt: '2026-01-01T00:00:00Z', onTimeUntil: '2099-01-01T00:00:00Z', closesAt: '2099-01-02T00:00:00Z', device: null, record: null }];
  assert.equal(timer?.delay, 30000);
  timer.callback();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(page.data.items[0]?.id, 'new-session');
  page.onHide();
  assert.equal(timer, undefined);
});

test('a member attaches a proof image and submits a leave request for an assigned sign-in', async () => {
  let definition;
  const calls = [];
  const assigned = { id: 'session-1', memberProfileId: 'profile-1', name: '上午签到', startsAt: '2026-01-01T00:00:00Z', onTimeUntil: '2099-01-01T00:00:00Z', closesAt: '2099-01-02T00:00:00Z', device: null, record: null, leave: null };
  let leave = null;
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require(path) { if (path.includes('date-time')) return { formatLocalDateTime }; return {
      callCommand: async (_name, input) => { calls.push(input); if (input.command === 'checkin.mine') return { result: [{ ...assigned, leave }] }; leave = { status: 'pending', submittedAt: '2026-01-01T00:00:00Z' }; return { result: leave }; },
      uploadCloudFile: async ({ cloudPath }) => ({ fileID: `cloud://dev.123/${cloudPath}` }),
    }; },
    wx: { stopBeaconDiscovery() {}, offBeaconUpdate() {}, chooseMedia({ success }) { success({ tempFiles: [{ tempFilePath: 'proof.jpg', size: 1024 }] }); } },
    setTimeout() { return 1; }, clearTimeout() {}, Date, Number, String, Promise, Error,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.load();
  page.openLeave({ currentTarget: { dataset: { id: assigned.id } } });
  page.onLeaveReason({ detail: { value: '身体不适需要请假' } });
  page.chooseLeaveImage();
  await page.submitLeave();
  assert.equal(calls.find((call) => call.command === 'checkin.leave-submit')?.sessionId, assigned.id);
  assert.match(calls.find((call) => call.command === 'checkin.leave-submit')?.proofFileId ?? '', /checkin-leave\/session-1\/profile-1\//);
  assert.equal(page.data.items[0].statusText, '请假待审核');
});

test('an unsigned member can request leave after a sign-in has ended', async () => {
  let definition;
  const calls = [];
  const closed = { id: 'closed-session', memberProfileId: 'profile-1', name: '已结束签到', startsAt: '2026-01-01T00:00:00Z', onTimeUntil: '2026-01-01T00:10:00Z', closesAt: '2026-01-01T00:20:00Z', device: null, record: null, leave: null };
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require(path) { if (path.includes('date-time')) return { formatLocalDateTime }; return {
      callCommand: async (_name, input) => { calls.push(input); return { result: input.command === 'checkin.mine' ? [closed] : { status: 'pending' } }; },
      uploadCloudFile: async ({ cloudPath }) => ({ fileID: `cloud://dev.123/${cloudPath}` }),
    }; },
    wx: { stopBeaconDiscovery() {}, offBeaconUpdate() {}, chooseMedia({ success }) { success({ tempFiles: [{ tempFilePath: 'proof.jpg', size: 1024 }] }); } },
    setTimeout() { return 1; }, clearTimeout() {}, Date, Number, String, Promise, Error,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.load();
  assert.equal(page.data.items[0].statusText, '已结束');
  assert.equal(page.data.items[0].canLeave, true);
  page.openLeave({ currentTarget: { dataset: { id: closed.id } } });
  page.onLeaveReason({ detail: { value: '因病未能到场，补交请假说明' } });
  page.chooseLeaveImage();
  await page.submitLeave();
  assert.equal(calls.some((call) => call.command === 'checkin.leave-submit' && call.sessionId === closed.id), true);
});

test('pending leave on a closed sign-in does not invite another onsite check-in', async () => {
  let definition;
  const closed = { id: 'closed-session', memberProfileId: 'profile-1', name: '已结束签到', startsAt: '2026-01-01T00:00:00Z', onTimeUntil: '2026-01-01T00:10:00Z', closesAt: '2026-01-01T00:20:00Z', device: null, record: null, leave: { status: 'pending', submittedAt: '2026-01-01T00:30:00Z' } };
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require(path) { if (path.includes('date-time')) return { formatLocalDateTime }; return { callCommand: async () => ({ result: [closed] }) }; },
    wx: { stopBeaconDiscovery() {}, offBeaconUpdate() {} },
    setTimeout() { return 1; }, clearTimeout() {}, Date, Number, String, Promise, Error,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.load();
  assert.equal(page.data.items[0].canCheckin, false);
  assert.equal(page.data.items[0].leaveNote, '请假申请已提交。签到已结束，请等待管理员审核。');
});

test('sign-in list shows the most recently published session first even if an older session is still open', async () => {
  let definition;
  const older = { id: 'older', name: '旧签到', createdAt: '2026-10-01T00:00:00Z', startsAt: '2026-10-01T00:00:00Z', onTimeUntil: '2099-01-01T00:00:00Z', closesAt: '2099-01-02T00:00:00Z', device: { uuid: 'a1b2c3d4-1111-2222-3333-444455556666', major: 1, minor: 1 }, record: null };
  const newer = { ...older, id: 'newer', name: '新签到', createdAt: '2026-10-08T00:00:00Z', startsAt: '2026-10-08T00:00:00Z', record: { status: 'on_time', checkedAt: '2026-10-08T01:00:00Z' } };
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; },
    require(path) { if (path.includes('date-time')) return { formatLocalDateTime }; return { callCommand: async () => ({ result: [older, newer] }) }; },
    wx: { stopBeaconDiscovery() {}, offBeaconUpdate() {} },
    setTimeout() { return 1; }, clearTimeout() {}, Date, Number, String, Promise, Error,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  await page.load();
  assert.deepEqual(Array.from(page.data.items, (item) => item.id), ['newer', 'older']);
});
