import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { isSuperAdministrator, needsRosterClaim } from '../services/identity-access.ts';
import { formatLocalDateTime } from '../services/date-time.ts';

const runtime = readFileSync(new URL('../pages/today/index.js', import.meta.url), 'utf8');
const flush = () => new Promise((resolve) => setImmediate(resolve));

function pageFor(organizations, tasks = [], beaconAtDiscovery = null) {
  let definition;
  let onUpdate;
  let currentOrganizations = organizations;
  let nextTimerId = 0;
  const timers = new Map();
  const calls = [];
  const navigation = [];
  const assigned = {
    id: 'session-1', name: '上午签到', location: '体育馆入口', instructions: '集合后签到',
    startsAt: '2026-01-01T00:00:00Z', onTimeUntil: '2099-01-01T00:00:00Z', closesAt: '2099-01-02T00:00:00Z',
    device: { uuid: 'a1b2c3d4-1111-2222-3333-444455556666', major: 12, minor: 34 }, record: null,
  };
  let checkins = [assigned];
  vm.runInNewContext(runtime, {
    exports: {}, Page(value) { definition = value; }, getApp() { return { globalData: {} }; },
    require(path) { if (path.includes('identity-access')) return { isSuperAdministrator, needsRosterClaim }; if (path.includes('date-time')) return { formatLocalDateTime }; return {
      callCommand: async (_name, input) => { calls.push(input.command); return { result: input.command === 'identity.session' ? { organizations: currentOrganizations } : input.command === 'checkin.mine' ? checkins : input.command === 'task.mine' ? tasks : { status: 'on_time' } }; },
      identityLoadError: () => '身份读取失败', scanAndConfirmWebLogin: async () => {}, webLoginScanError: () => '',
    }; },
    wx: {
      getMenuButtonBoundingClientRect: () => ({ top: 24, left: 320 }), getWindowInfo: () => ({ windowWidth: 390 }),
      openBluetoothAdapter({ success }) { success(); }, startBeaconDiscovery({ success }) { if (beaconAtDiscovery) onUpdate?.({ beacons: [beaconAtDiscovery] }); success(); },
      onBeaconUpdate(callback) { onUpdate = callback; }, offBeaconUpdate() {}, stopBeaconDiscovery() {},
      navigateTo({ url }) { navigation.push(url); }, showToast() {},
    },
    setTimeout(callback, delay) { const id = ++nextTimerId; timers.set(id, { callback, delay }); return id; },
    clearTimeout(id) { timers.delete(id); }, Date, Number, String, Promise, Error,
  });
  const page = { ...definition, data: { ...definition.data }, setData(update) { Object.assign(this.data, update); } };
  return { page, calls, navigation, assigned, timers, setOrganizations: (value) => { currentOrganizations = value; }, setCheckins: (value) => { checkins = value; },
    fireTimer: async (delay) => { const entry = [...timers].find(([, timer]) => timer.delay === delay); assert.ok(entry, `missing ${delay} ms timer`); timers.delete(entry[0]); entry[1].callback(); await flush(); await flush(); },
    emit: (beacons) => onUpdate?.({ beacons }) };
}

test('first visit keeps the home visible and asks for identity only when starting sign-in', async () => {
  const { page, calls, navigation } = pageFor([]);
  page.onShow();
  await flush();
  assert.equal(page.data.claimRequired, true);
  assert.deepEqual(calls, ['identity.session']);
  page.goCheckin();
  assert.equal(page.data.claimVisible, true);
  assert.deepEqual(navigation, []);
});

test('super administrator can use the account without claiming a roster identity', async () => {
  const { page, calls, navigation } = pageFor([{ id: 'org', name: '青柠集ONE', grants: [{ role: 'super_admin' }] }]);
  page.onShow();
  await flush();
  await flush();
  assert.equal(page.data.claimRequired, false);
  assert.equal(page.data.name, '你好');
  assert.ok(calls.includes('checkin.mine'));
  page.goCheckin();
  assert.equal(page.data.claimVisible, false);
  assert.deepEqual(navigation, ['/pages/checkin/index']);
  page.onHide();
});

test('claimed member sees the signal and signs in from home only after tapping', async () => {
  const { page, calls, assigned, emit } = pageFor([{ id: 'org', name: '青柠集ONE', memberName: '成员甲', memberProfileId: 'member-1' }]);
  page.onShow();
  await flush();
  await flush();
  assert.equal(page.data.claimRequired, false);
  assert.equal(page.data.currentCheckin.name, '上午签到');
  assert.equal(page.data.currentCheckin.location, '体育馆入口');
  assert.equal(page.data.currentCheckin.instructions, '集合后签到');
  assert.equal(page.data.signalStatus, 'searching');
  emit([{ uuid: assigned.device.uuid, major: 12, minor: 34, rssi: -50 }]);
  assert.equal(page.data.signalStatus, 'nearby');
  assert.deepEqual(calls, ['identity.session', 'checkin.mine']);
  await page.goCheckin();
  await flush();
  assert.ok(calls.includes('checkin.submit'));
  page.onHide();
  assert.equal(page.data.signalStatus, 'idle');
});

test('home observes a beacon announced as discovery starts', async () => {
  const beacon = { uuid: 'a1b2c3d4-1111-2222-3333-444455556666', major: 12, minor: 34, rssi: -50 };
  const { page } = pageFor([{ id: 'org', memberName: '成员甲', memberProfileId: 'member-1' }], [], beacon);
  page.onShow();
  await flush();
  await flush();
  assert.equal(page.data.signalStatus, 'nearby');
  assert.equal(page.observedBeacon?.sessionId, 'session-1');
});

test('nearby signal expires visibly and detection resumes automatically', async () => {
  const { page, assigned, emit, fireTimer } = pageFor([{ id: 'org', memberProfileId: 'member-1' }]);
  page.onShow();
  await flush();
  await flush();
  emit([{ uuid: assigned.device.uuid, major: 12, minor: 34, rssi: -50 }]);
  assert.equal(page.data.signalStatus, 'nearby');
  await fireTimer(20000);
  assert.equal(page.observedBeacon, null);
  assert.equal(page.data.signalStatus, 'searching');
  page.onHide();
});

test('home explains when an assigned check-in has already ended', async () => {
  const { page, assigned } = pageFor([{ id: 'org', memberName: '成员甲', memberProfileId: 'member-1' }]);
  assigned.closesAt = '2026-01-01T01:00:00Z';
  page.onShow();
  await flush();
  await flush();
  assert.equal(page.data.currentCheckin, null);
  assert.match(page.data.checkinEmptyMessage, /已结束/);
});

test('home discovers a web-claimed identity and its check-in without reopening the mini program', async () => {
  const { page, calls, setOrganizations, fireTimer } = pageFor([]);
  page.onShow();
  await flush();
  setOrganizations([{ id: 'org', memberName: '成员甲', memberProfileId: 'member-1' }]);
  await fireTimer(45000);
  assert.equal(page.data.claimRequired, false);
  assert.equal(page.data.currentCheckin?.id, 'session-1');
  assert.deepEqual(calls.slice(0, 3), ['identity.session', 'identity.session', 'checkin.mine']);
  page.onHide();
});

test('home retries the beacon search after a timeout while the task is open', async () => {
  const { page, fireTimer, timers } = pageFor([{ id: 'org', memberProfileId: 'member-1' }]);
  page.onShow();
  await flush();
  await flush();
  await fireTimer(12000);
  assert.equal(page.data.signalStatus, 'not_found');
  await fireTimer(8000);
  assert.equal(page.data.signalStatus, 'searching');
  page.onHide();
  assert.equal(timers.size, 0);
});

test('home distinguishes a beacon with matching UUID but different Major or Minor', async () => {
  const { page, assigned, emit, fireTimer } = pageFor([{ id: 'org', memberProfileId: 'member-1' }]);
  page.onShow();
  await flush();
  await flush();
  emit([{ uuid: assigned.device.uuid.toUpperCase(), major: 12, minor: 99, rssi: -45 }]);
  await fireTimer(12000);
  assert.equal(page.data.signalStatus, 'not_found');
  assert.match(page.data.signalMessage, /Minor.*99.*34/);
  page.onHide();
});

test('home picks up a newly published check-in without reopening the page', async () => {
  const { page, assigned, setCheckins, fireTimer } = pageFor([{ id: 'org', memberProfileId: 'member-1' }]);
  setCheckins([]);
  page.onShow();
  await flush();
  await flush();
  assert.equal(page.data.currentCheckin, null);
  setCheckins([assigned]);
  await fireTimer(45000);
  assert.equal(page.data.currentCheckin?.id, 'session-1');
  page.onHide();
});

test('stale nearby evidence triggers a fresh scan instead of submitting', async () => {
  const { page, calls, assigned, emit } = pageFor([{ id: 'org', memberName: '成员甲', memberProfileId: 'member-1' }]);
  page.onShow();
  await flush();
  await flush();
  emit([{ uuid: assigned.device.uuid, major: 12, minor: 34, rssi: -50 }]);
  page.observedBeacon.at = 0;
  await page.goCheckin();
  assert.ok(!calls.includes('checkin.submit'));
  assert.equal(page.observedBeacon, null);
  page.onHide();
});

test('home does not fetch document tasks that belong in the task tab', async () => {
  const tasks = [{ name: '提交资料', status: 'not_submitted', dueAt: '2099-01-01T00:00:00Z' }];
  const { page, calls } = pageFor([{ id: 'org', memberProfileId: 'member-1', memberWorkspaces: [{ managerId: 'owner' }] }], tasks);
  page.onShow();
  await flush();
  await flush();
  assert.ok(!calls.includes('task.mine'));
  page.onHide();
});
