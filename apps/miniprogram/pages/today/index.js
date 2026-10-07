"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
const cloud_1 = require("../../services/cloud");
const date_time_1 = require("../../services/date-time");
const web_login_1 = require("../../services/web-login");
const identity_access_1 = require("../../services/identity-access");
const resultFrom = (response) => response?.result ?? response;
const when = (value) => (0, date_time_1.formatLocalDateTime)(value);
const beaconMatches = (beacon, item) => item.device && beacon.uuid.toLowerCase() === item.device.uuid.toLowerCase() && Number(beacon.major) === item.device.major && Number(beacon.minor) === item.device.minor;
Page({
    pageVisible: false,
    observedBeacon: null,
    scanHandler: null,
    scanTimer: null,
    scanStaleTimer: null,
    scanRetryTimer: null,
    refreshTimer: null,
    tickTimer: null,
    scanVersion: 0,
    data: {
        name: '你好', organizationName: '正在读取微信身份…', claimRequired: false, claimVisible: false, identityLoading: true,
        currentCheckin: null, signalStatus: 'idle', signalMessage: '', checkinPhaseText: '', checkinPhaseTone: 'upcoming', checkinEmptyMessage: '管理员发布签到后，这里会显示时间、地点和事项。',
        checkinBusy: false, checkinResult: '',
        headerTop: 24,
    },
    onLoad() {
        const menu = wx.getMenuButtonBoundingClientRect();
        this.setData({ headerTop: Math.max(20, menu.top) });
    },
    onShow() { this.pageVisible = true; void this.loadIdentity(); },
    onHide() { this.pageVisible = false; this.clearTimers(); this.observedBeacon = null; this.stopBeaconSearch(); },
    onUnload() { this.pageVisible = false; this.clearTimers(); this.observedBeacon = null; this.stopBeaconSearch(); },
    clearTimers() {
        if (this.refreshTimer)
            clearTimeout(this.refreshTimer);
        if (this.scanRetryTimer)
            clearTimeout(this.scanRetryTimer);
        if (this.scanStaleTimer)
            clearTimeout(this.scanStaleTimer);
        if (this.tickTimer)
            clearTimeout(this.tickTimer);
        this.refreshTimer = this.scanRetryTimer = this.scanStaleTimer = this.tickTimer = null;
    },
    scheduleRefresh(delay, identity = false) {
        if (this.refreshTimer)
            clearTimeout(this.refreshTimer);
        if (!this.pageVisible)
            return;
        this.refreshTimer = setTimeout(() => {
            this.refreshTimer = null;
            if (identity)
                void this.loadIdentity(true);
            else
                void this.loadCheckin();
        }, delay);
    },
    updatePhase() {
        const item = this.data.currentCheckin;
        if (!item)
            return;
        const current = Date.now();
        const starts = Date.parse(item.startsAt);
        const onTime = Date.parse(item.onTimeUntil);
        const closes = Date.parse(item.closesAt);
        const target = current < starts ? starts : current <= onTime ? onTime : closes;
        const seconds = Math.max(0, Math.ceil((target - current) / 1000));
        const remaining = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
        const checkinPhaseTone = current < starts ? 'upcoming' : current <= onTime ? 'on_time' : current <= closes ? 'late' : 'ended';
        const checkinPhaseText = checkinPhaseTone === 'upcoming' ? `距开始 ${remaining}` : checkinPhaseTone === 'on_time' ? `准时签到剩余 ${remaining}`
            : checkinPhaseTone === 'late' ? `迟到签到剩余 ${remaining}` : '签到已结束';
        this.setData({ checkinPhaseText, checkinPhaseTone });
    },
    startPhaseClock() {
        if (this.tickTimer)
            clearTimeout(this.tickTimer);
        if (!this.data.currentCheckin || !this.pageVisible)
            return;
        const tick = () => {
            if (!this.pageVisible || !this.data.currentCheckin)
                return;
            this.updatePhase();
            this.tickTimer = setTimeout(tick, 1000);
        };
        tick();
    },
    async loadIdentity(silent = false) {
        if (typeof getApp !== 'function')
            return;
        this.stopBeaconSearch();
        this.observedBeacon = null;
        if (!silent)
            this.setData({ organizationName: '正在读取微信身份…', identityLoading: true, signalMessage: '' });
        try {
            const session = resultFrom(await (0, cloud_1.callCommand)('identity', { command: 'identity.session' }));
            getApp().globalData.identitySession = session;
            if (!this.pageVisible)
                return;
            const organization = session.organizations?.find((item) => item.memberProfileId) ?? session.organizations?.[0];
            const claimRequired = (0, identity_access_1.needsRosterClaim)(session.organizations);
            this.setData({
                name: organization?.memberName ? `你好，${organization.memberName}` : '你好',
                organizationName: organization?.name ?? '微信身份已连接',
                claimRequired, identityLoading: false, currentCheckin: null, signalStatus: 'idle',
                checkinEmptyMessage: '管理员发布签到后，这里会显示时间、地点和事项。',
            });
            if (claimRequired)
                this.scheduleRefresh(45000, true);
            else {
                await this.loadCheckin();
            }
        }
        catch (error) {
            if (this.pageVisible) {
                this.setData({ organizationName: (0, web_login_1.identityLoadError)(error), identityLoading: false, signalStatus: 'error', signalMessage: '身份读取失败，正在自动重试。' });
                this.scheduleRefresh(30000, true);
            }
        }
    },
    async loadCheckin() {
        try {
            const items = resultFrom(await (0, cloud_1.callCommand)('identity', { command: 'checkin.mine' }));
            if (!this.pageVisible)
                return;
            const current = Date.now();
            const pending = items.filter((item) => !item.record && item.leave?.status !== 'approved' && current <= Date.parse(item.closesAt))
                .sort((left, right) => Date.parse(left.startsAt) - Date.parse(right.startsAt));
            const active = pending.filter((item) => current >= Date.parse(item.startsAt));
            const selected = active[0] ?? pending[0] ?? null;
            const latest = [...items].sort((left, right) => Date.parse(right.closesAt) - Date.parse(left.closesAt))[0];
            const checkinEmptyMessage = latest?.record ? '最近一次签到已完成。签到记录可在下方「签到」页查看。'
                : latest?.leave?.status === 'approved' ? '最近一次请假已获批准。详情可在下方「签到」页查看。'
                    : latest && Date.parse(latest.closesAt) < current ? `最近一次签到已结束（${when(latest.closesAt)}）。详情可在下方「签到」页查看。`
                        : '当前微信身份暂无签到安排；新任务发布后会自动显示。';
            this.observedBeacon = null;
            if (this.scanRetryTimer)
                clearTimeout(this.scanRetryTimer);
            this.scanRetryTimer = null;
            this.stopBeaconSearch();
            this.setData({ currentCheckin: selected ? { ...selected, timeText: `${when(selected.startsAt)} 至 ${when(selected.closesAt)}` } : null,
                signalStatus: active.length ? 'searching' : selected ? 'upcoming' : 'idle', signalMessage: active.length ? '正在查找附近的签到设备…' : selected ? '签到尚未开始，开始后会自动查找附近设备。' : '', checkinEmptyMessage });
            this.startPhaseClock();
            const boundary = selected ? current < Date.parse(selected.startsAt) ? Date.parse(selected.startsAt) : Date.parse(selected.closesAt) : Infinity;
            this.scheduleRefresh(Math.max(500, Math.min(45000, boundary - current + 100)));
            if (active.length)
                await this.startBeaconSearch(active);
        }
        catch {
            if (this.pageVisible) {
                this.setData({ signalStatus: 'error', signalMessage: '签到任务暂时无法读取，正在自动重试。' });
                this.scheduleRefresh(30000);
            }
        }
    },
    stopBeaconSearch() {
        this.scanVersion += 1;
        if (this.scanTimer)
            clearTimeout(this.scanTimer);
        if (this.scanStaleTimer)
            clearTimeout(this.scanStaleTimer);
        this.scanTimer = null;
        this.scanStaleTimer = null;
        if (this.scanHandler)
            wx.offBeaconUpdate(this.scanHandler);
        this.scanHandler = null;
        wx.stopBeaconDiscovery({ fail: () => { } });
        this.setData({ signalStatus: 'idle' });
    },
    async startBeaconSearch(items) {
        const candidates = items.filter((item) => item.device);
        if (!candidates.length)
            return this.setData({ signalStatus: 'unavailable', signalMessage: '当前签到设备暂不可用，请联系管理员。' });
        this.stopBeaconSearch();
        const version = this.scanVersion;
        let mismatchedParts = null;
        this.setData({ signalStatus: 'searching', signalMessage: '正在查找附近的签到设备…' });
        try {
            await new Promise((resolve, reject) => wx.openBluetoothAdapter({ success: () => resolve(), fail: reject }));
            if (!this.pageVisible || version !== this.scanVersion)
                return;
            const uuids = [...new Set(candidates.map((item) => item.device.uuid))];
            this.scanHandler = ({ beacons }) => {
                const matched = candidates.find((item) => beacons.some((beacon) => beaconMatches(beacon, item)));
                if (version !== this.scanVersion)
                    return;
                if (!matched) {
                    for (const beacon of beacons) {
                        const sameUuid = candidates.find((item) => item.device?.uuid.toLowerCase() === beacon.uuid.toLowerCase());
                        if (sameUuid?.device)
                            mismatchedParts = { observedMajor: Number(beacon.major), observedMinor: Number(beacon.minor), expectedMajor: sameUuid.device.major, expectedMinor: sameUuid.device.minor };
                    }
                    return;
                }
                const beacon = beacons.find((candidate) => beaconMatches(candidate, matched));
                this.stopBeaconSearch();
                if (beacon)
                    this.observedBeacon = { sessionId: matched.id, beacon, at: Date.now() };
                this.setData({ currentCheckin: { ...matched, timeText: `${when(matched.startsAt)} 至 ${when(matched.closesAt)}` }, signalStatus: 'nearby', signalMessage: '已发现附近设备，可以签到。' });
                this.scanStaleTimer = setTimeout(() => {
                    this.scanStaleTimer = null;
                    if (!this.pageVisible || this.observedBeacon?.sessionId !== matched.id)
                        return;
                    this.observedBeacon = null;
                    if (Date.now() <= Date.parse(matched.closesAt))
                        void this.startBeaconSearch(candidates);
                    else
                        void this.loadCheckin();
                }, 20000);
            };
            wx.onBeaconUpdate(this.scanHandler);
            await new Promise((resolve, reject) => wx.startBeaconDiscovery({ uuids, success: () => resolve(), fail: reject }));
            if (!this.pageVisible || version !== this.scanVersion)
                return;
            this.scanTimer = setTimeout(() => {
                if (version !== this.scanVersion)
                    return;
                this.stopBeaconSearch();
                const signalMessage = mismatchedParts
                    ? `已收到同 UUID 的设备信号，但 Major/Minor 是 ${mismatchedParts.observedMajor}/${mismatchedParts.observedMinor}，本次签到登记为 ${mismatchedParts.expectedMajor}/${mismatchedParts.expectedMinor}。请管理员核对设备参数。`
                    : '未收到本次签到设备的匹配信号。请靠近管理员，确认设备正在广播且手机蓝牙、定位已开启；即将继续查找。';
                this.setData({ signalStatus: 'not_found', signalMessage });
                this.scanRetryTimer = setTimeout(() => {
                    this.scanRetryTimer = null;
                    if (!this.pageVisible)
                        return;
                    const open = items.filter((item) => !item.record && Date.now() <= Date.parse(item.closesAt));
                    if (open.length)
                        void this.startBeaconSearch(open);
                    else
                        void this.loadCheckin();
                }, 8000);
            }, 12000);
        }
        catch {
            if (version !== this.scanVersion)
                return;
            this.stopBeaconSearch();
            this.setData({ signalStatus: 'error', signalMessage: '无法扫描附近设备。请检查蓝牙和定位权限后重试。' });
        }
    },
    retrySignal() { if (!this.data.claimRequired)
        void this.loadCheckin(); },
    closeClaim() { this.setData({ claimVisible: false }); },
    onClaimed() { this.setData({ claimVisible: false }); void this.loadIdentity(); },
    async goCheckin() {
        if (this.data.claimRequired)
            return this.setData({ claimVisible: true });
        const observed = this.observedBeacon;
        if (!observed || observed.sessionId !== this.data.currentCheckin?.id)
            return wx.navigateTo({ url: '/pages/checkin/index' });
        if (Date.now() - observed.at > 20000) {
            this.observedBeacon = null;
            this.setData({ signalStatus: 'searching', signalMessage: '设备信号已过期，正在重新查找…' });
            return this.retrySignal();
        }
        if (this.data.checkinBusy)
            return;
        this.observedBeacon = null;
        this.setData({ checkinBusy: true, checkinResult: '' });
        try {
            const beacon = observed.beacon;
            const response = await (0, cloud_1.callCommand)('identity', { command: 'checkin.submit', sessionId: observed.sessionId, uuid: beacon.uuid, major: beacon.major, minor: beacon.minor, rssi: beacon.rssi });
            const record = resultFrom(response);
            await this.loadCheckin();
            this.setData({ checkinResult: record.status === 'on_time' ? '签到成功，已记录为准时。' : '签到成功，已记录为迟到。' });
        }
        catch (error) {
            this.setData({ checkinResult: error instanceof Error ? error.message : '签到未完成，请重试。' });
            void this.loadCheckin();
        }
        finally {
            this.setData({ checkinBusy: false });
        }
    },
});
