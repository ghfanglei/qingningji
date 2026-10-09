"use strict";
var __assign = (this && this.__assign) || function () {
    __assign = Object.assign || function(t) {
        for (var s, i = 1, n = arguments.length; i < n; i++) {
            s = arguments[i];
            for (var p in s) if (Object.prototype.hasOwnProperty.call(s, p))
                t[p] = s[p];
        }
        return t;
    };
    return __assign.apply(this, arguments);
};
var __awaiter = (this && this.__awaiter) || function (thisArg, _arguments, P, generator) {
    function adopt(value) { return value instanceof P ? value : new P(function (resolve) { resolve(value); }); }
    return new (P || (P = Promise))(function (resolve, reject) {
        function fulfilled(value) { try { step(generator.next(value)); } catch (e) { reject(e); } }
        function rejected(value) { try { step(generator["throw"](value)); } catch (e) { reject(e); } }
        function step(result) { result.done ? resolve(result.value) : adopt(result.value).then(fulfilled, rejected); }
        step((generator = generator.apply(thisArg, _arguments || [])).next());
    });
};
var __generator = (this && this.__generator) || function (thisArg, body) {
    var _ = { label: 0, sent: function() { if (t[0] & 1) throw t[1]; return t[1]; }, trys: [], ops: [] }, f, y, t, g = Object.create((typeof Iterator === "function" ? Iterator : Object).prototype);
    return g.next = verb(0), g["throw"] = verb(1), g["return"] = verb(2), typeof Symbol === "function" && (g[Symbol.iterator] = function() { return this; }), g;
    function verb(n) { return function (v) { return step([n, v]); }; }
    function step(op) {
        if (f) throw new TypeError("Generator is already executing.");
        while (g && (g = 0, op[0] && (_ = 0)), _) try {
            if (f = 1, y && (t = op[0] & 2 ? y["return"] : op[0] ? y["throw"] || ((t = y["return"]) && t.call(y), 0) : y.next) && !(t = t.call(y, op[1])).done) return t;
            if (y = 0, t) op = [op[0] & 2, t.value];
            switch (op[0]) {
                case 0: case 1: t = op; break;
                case 4: _.label++; return { value: op[1], done: false };
                case 5: _.label++; y = op[1]; op = [0]; continue;
                case 7: op = _.ops.pop(); _.trys.pop(); continue;
                default:
                    if (!(t = _.trys, t = t.length > 0 && t[t.length - 1]) && (op[0] === 6 || op[0] === 2)) { _ = 0; continue; }
                    if (op[0] === 3 && (!t || (op[1] > t[0] && op[1] < t[3]))) { _.label = op[1]; break; }
                    if (op[0] === 6 && _.label < t[1]) { _.label = t[1]; t = op; break; }
                    if (t && _.label < t[2]) { _.label = t[2]; _.ops.push(op); break; }
                    if (t[2]) _.ops.pop();
                    _.trys.pop(); continue;
            }
            op = body.call(thisArg, _);
        } catch (e) { op = [6, e]; y = 0; } finally { f = t = 0; }
        if (op[0] & 5) throw op[1]; return { value: op[0] ? op[1] : void 0, done: true };
    }
};
Object.defineProperty(exports, "__esModule", { value: true });
var cloud_1 = require("../../services/cloud");
var date_time_1 = require("../../services/date-time");
var web_login_1 = require("../../services/web-login");
var identity_access_1 = require("../../services/identity-access");
var resultFrom = function (response) { var _a; return (_a = response === null || response === void 0 ? void 0 : response.result) !== null && _a !== void 0 ? _a : response; };
var when = function (value) { return (0, date_time_1.formatLocalDateTime)(value); };
var beaconMatches = function (beacon, item) { return item.device && beacon.uuid.toLowerCase() === item.device.uuid.toLowerCase() && Number(beacon.major) === item.device.major && Number(beacon.minor) === item.device.minor; };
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
    onLoad: function () {
        var menu = wx.getMenuButtonBoundingClientRect();
        this.setData({ headerTop: Math.max(20, menu.top) });
    },
    onShow: function () { this.pageVisible = true; void this.loadIdentity(); },
    onHide: function () { this.pageVisible = false; this.clearTimers(); this.observedBeacon = null; this.stopBeaconSearch(); },
    onUnload: function () { this.pageVisible = false; this.clearTimers(); this.observedBeacon = null; this.stopBeaconSearch(); },
    clearTimers: function () {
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
    scheduleRefresh: function (delay, identity) {
        var _this = this;
        if (identity === void 0) { identity = false; }
        if (this.refreshTimer)
            clearTimeout(this.refreshTimer);
        if (!this.pageVisible)
            return;
        this.refreshTimer = setTimeout(function () {
            _this.refreshTimer = null;
            if (identity)
                void _this.loadIdentity(true);
            else
                void _this.loadCheckin();
        }, delay);
    },
    updatePhase: function () {
        var item = this.data.currentCheckin;
        if (!item)
            return;
        var current = Date.now();
        var starts = Date.parse(item.startsAt);
        var onTime = Date.parse(item.onTimeUntil);
        var closes = Date.parse(item.closesAt);
        var target = current < starts ? starts : current <= onTime ? onTime : closes;
        var seconds = Math.max(0, Math.ceil((target - current) / 1000));
        var remaining = "".concat(Math.floor(seconds / 60), ":").concat(String(seconds % 60).padStart(2, '0'));
        var checkinPhaseTone = current < starts ? 'upcoming' : current <= onTime ? 'on_time' : current <= closes ? 'late' : 'ended';
        var checkinPhaseText = checkinPhaseTone === 'upcoming' ? "\u8DDD\u5F00\u59CB ".concat(remaining) : checkinPhaseTone === 'on_time' ? "\u51C6\u65F6\u7B7E\u5230\u5269\u4F59 ".concat(remaining)
            : checkinPhaseTone === 'late' ? "\u8FDF\u5230\u7B7E\u5230\u5269\u4F59 ".concat(remaining) : '签到已结束';
        this.setData({ checkinPhaseText: checkinPhaseText, checkinPhaseTone: checkinPhaseTone });
    },
    startPhaseClock: function () {
        var _this = this;
        if (this.tickTimer)
            clearTimeout(this.tickTimer);
        if (!this.data.currentCheckin || !this.pageVisible)
            return;
        var tick = function () {
            if (!_this.pageVisible || !_this.data.currentCheckin)
                return;
            _this.updatePhase();
            _this.tickTimer = setTimeout(tick, 1000);
        };
        tick();
    },
    loadIdentity: function () {
        return __awaiter(this, arguments, void 0, function (silent) {
            var session, _a, organization, claimRequired, error_1;
            var _b, _c, _d, _e;
            if (silent === void 0) { silent = false; }
            return __generator(this, function (_f) {
                switch (_f.label) {
                    case 0:
                        if (typeof getApp !== 'function')
                            return [2 /*return*/];
                        this.stopBeaconSearch();
                        this.observedBeacon = null;
                        if (!silent)
                            this.setData({ organizationName: '正在读取微信身份…', identityLoading: true, signalMessage: '' });
                        _f.label = 1;
                    case 1:
                        _f.trys.push([1, 6, , 7]);
                        _a = resultFrom;
                        return [4 /*yield*/, (0, cloud_1.callCommand)('identity', { command: 'identity.session' })];
                    case 2:
                        session = _a.apply(void 0, [_f.sent()]);
                        getApp().globalData.identitySession = session;
                        if (!this.pageVisible)
                            return [2 /*return*/];
                        organization = (_c = (_b = session.organizations) === null || _b === void 0 ? void 0 : _b.find(function (item) { return item.memberProfileId; })) !== null && _c !== void 0 ? _c : (_d = session.organizations) === null || _d === void 0 ? void 0 : _d[0];
                        claimRequired = (0, identity_access_1.needsRosterClaim)(session.organizations);
                        this.setData({
                            name: (organization === null || organization === void 0 ? void 0 : organization.memberName) ? "\u4F60\u597D\uFF0C".concat(organization.memberName) : '你好',
                            organizationName: (_e = organization === null || organization === void 0 ? void 0 : organization.name) !== null && _e !== void 0 ? _e : '微信身份已连接',
                            claimRequired: claimRequired,
                            identityLoading: false, currentCheckin: null, signalStatus: 'idle',
                            checkinEmptyMessage: '管理员发布签到后，这里会显示时间、地点和事项。',
                        });
                        if (!claimRequired) return [3 /*break*/, 3];
                        this.scheduleRefresh(45000, true);
                        return [3 /*break*/, 5];
                    case 3: return [4 /*yield*/, this.loadCheckin()];
                    case 4:
                        _f.sent();
                        _f.label = 5;
                    case 5: return [3 /*break*/, 7];
                    case 6:
                        error_1 = _f.sent();
                        if (this.pageVisible) {
                            this.setData({ organizationName: (0, web_login_1.identityLoadError)(error_1), identityLoading: false, signalStatus: 'error', signalMessage: '身份读取失败，正在自动重试。' });
                            this.scheduleRefresh(30000, true);
                        }
                        return [3 /*break*/, 7];
                    case 7: return [2 /*return*/];
                }
            });
        });
    },
    loadCheckin: function () {
        return __awaiter(this, void 0, void 0, function () {
            var items, _a, current_1, pending, active, selected, latest, checkinEmptyMessage, boundary, _b;
            var _c, _d, _e;
            return __generator(this, function (_f) {
                switch (_f.label) {
                    case 0:
                        _f.trys.push([0, 4, , 5]);
                        _a = resultFrom;
                        return [4 /*yield*/, (0, cloud_1.callCommand)('identity', { command: 'checkin.mine' })];
                    case 1:
                        items = _a.apply(void 0, [_f.sent()]);
                        if (!this.pageVisible)
                            return [2 /*return*/];
                        current_1 = Date.now();
                        pending = items.filter(function (item) { var _a; return !item.record && ((_a = item.leave) === null || _a === void 0 ? void 0 : _a.status) !== 'approved' && current_1 <= Date.parse(item.closesAt); })
                            .sort(function (left, right) { return Date.parse(left.startsAt) - Date.parse(right.startsAt); });
                        active = pending.filter(function (item) { return current_1 >= Date.parse(item.startsAt); })
                            .sort(function (left, right) { return Date.parse(right.startsAt) - Date.parse(left.startsAt); });
                        selected = (_d = (_c = active[0]) !== null && _c !== void 0 ? _c : pending[0]) !== null && _d !== void 0 ? _d : null;
                        latest = items.slice().sort(function (left, right) { return Date.parse(right.closesAt) - Date.parse(left.closesAt); })[0];
                        checkinEmptyMessage = (latest === null || latest === void 0 ? void 0 : latest.record) ? '最近一次签到已完成。签到记录可在下方「签到」页查看。'
                            : ((_e = latest === null || latest === void 0 ? void 0 : latest.leave) === null || _e === void 0 ? void 0 : _e.status) === 'approved' ? '最近一次请假已获批准。详情可在下方「签到」页查看。'
                                : latest && Date.parse(latest.closesAt) < current_1 ? "\u6700\u8FD1\u4E00\u6B21\u7B7E\u5230\u5DF2\u7ED3\u675F\uFF08".concat(when(latest.closesAt), "\uFF09\u3002\u8BE6\u60C5\u53EF\u5728\u4E0B\u65B9\u300C\u7B7E\u5230\u300D\u9875\u67E5\u770B\u3002")
                                    : '当前微信身份暂无签到安排；新任务发布后会自动显示。';
                        this.observedBeacon = null;
                        if (this.scanRetryTimer)
                            clearTimeout(this.scanRetryTimer);
                        this.scanRetryTimer = null;
                        this.stopBeaconSearch();
                        this.setData({ currentCheckin: selected ? __assign(__assign({}, selected), { timeText: "".concat(when(selected.startsAt), " \u81F3 ").concat(when(selected.closesAt)) }) : null,
                            signalStatus: active.length ? 'searching' : selected ? 'upcoming' : 'idle', signalMessage: active.length ? '正在查找附近的签到设备…' : selected ? '签到尚未开始，开始后会自动查找附近设备。' : '', checkinEmptyMessage: checkinEmptyMessage });
                        this.startPhaseClock();
                        boundary = selected ? current_1 < Date.parse(selected.startsAt) ? Date.parse(selected.startsAt) : Date.parse(selected.closesAt) : Infinity;
                        this.scheduleRefresh(Math.max(500, Math.min(45000, boundary - current_1 + 100)));
                        if (!active.length) return [3 /*break*/, 3];
                        return [4 /*yield*/, this.startBeaconSearch(active)];
                    case 2:
                        _f.sent();
                        _f.label = 3;
                    case 3: return [3 /*break*/, 5];
                    case 4:
                        _b = _f.sent();
                        if (this.pageVisible) {
                            this.setData({ signalStatus: 'error', signalMessage: '签到任务暂时无法读取，正在自动重试。' });
                            this.scheduleRefresh(30000);
                        }
                        return [3 /*break*/, 5];
                    case 5: return [2 /*return*/];
                }
            });
        });
    },
    stopBeaconSearch: function () {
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
        wx.stopBeaconDiscovery({ fail: function () { } });
        this.setData({ signalStatus: 'idle' });
    },
    startBeaconSearch: function (items) {
        return __awaiter(this, void 0, void 0, function () {
            var candidates, version, mismatchedParts, uuids_1, _a;
            var _this = this;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        candidates = items.filter(function (item) { return item.device; });
                        if (!candidates.length)
                            return [2 /*return*/, this.setData({ signalStatus: 'unavailable', signalMessage: '当前签到设备暂不可用，请联系管理员。' })];
                        this.stopBeaconSearch();
                        version = this.scanVersion;
                        mismatchedParts = null;
                        this.setData({ signalStatus: 'searching', signalMessage: '正在查找附近的签到设备…' });
                        _b.label = 1;
                    case 1:
                        _b.trys.push([1, 4, , 5]);
                        return [4 /*yield*/, new Promise(function (resolve, reject) { return wx.openBluetoothAdapter({ success: function () { return resolve(); }, fail: reject }); })];
                    case 2:
                        _b.sent();
                        if (!this.pageVisible || version !== this.scanVersion)
                            return [2 /*return*/];
                        uuids_1 = Array.from(new Set(candidates.map(function (item) { return item.device.uuid; })));
                        this.scanHandler = function (_a) {
                            var beacons = _a.beacons;
                            var matched = candidates.find(function (item) { return beacons.some(function (beacon) { return beaconMatches(beacon, item); }); });
                            if (version !== _this.scanVersion)
                                return;
                            if (!matched) {
                                var _loop_1 = function (beacon_1) {
                                    var sameUuid = candidates.find(function (item) { var _a; return ((_a = item.device) === null || _a === void 0 ? void 0 : _a.uuid.toLowerCase()) === beacon_1.uuid.toLowerCase(); });
                                    if (sameUuid === null || sameUuid === void 0 ? void 0 : sameUuid.device)
                                        mismatchedParts = { observedMajor: Number(beacon_1.major), observedMinor: Number(beacon_1.minor), expectedMajor: sameUuid.device.major, expectedMinor: sameUuid.device.minor };
                                };
                                for (var _i = 0, beacons_1 = beacons; _i < beacons_1.length; _i++) {
                                    var beacon_1 = beacons_1[_i];
                                    _loop_1(beacon_1);
                                }
                                return;
                            }
                            var beacon = beacons.find(function (candidate) { return beaconMatches(candidate, matched); });
                            _this.stopBeaconSearch();
                            if (beacon)
                                _this.observedBeacon = { sessionId: matched.id, beacon: beacon, at: Date.now() };
                            _this.setData({ currentCheckin: __assign(__assign({}, matched), { timeText: "".concat(when(matched.startsAt), " \u81F3 ").concat(when(matched.closesAt)) }), signalStatus: 'nearby', signalMessage: '已发现附近设备，可以签到。' });
                            _this.scanStaleTimer = setTimeout(function () {
                                var _a;
                                _this.scanStaleTimer = null;
                                if (!_this.pageVisible || ((_a = _this.observedBeacon) === null || _a === void 0 ? void 0 : _a.sessionId) !== matched.id)
                                    return;
                                _this.observedBeacon = null;
                                if (Date.now() <= Date.parse(matched.closesAt))
                                    void _this.startBeaconSearch(candidates);
                                else
                                    void _this.loadCheckin();
                            }, 20000);
                        };
                        wx.onBeaconUpdate(this.scanHandler);
                        return [4 /*yield*/, new Promise(function (resolve, reject) { return wx.startBeaconDiscovery({ uuids: uuids_1, success: function () { return resolve(); }, fail: reject }); })];
                    case 3:
                        _b.sent();
                        if (!this.pageVisible || version !== this.scanVersion)
                            return [2 /*return*/];
                        this.scanTimer = setTimeout(function () {
                            if (version !== _this.scanVersion)
                                return;
                            _this.stopBeaconSearch();
                            var signalMessage = mismatchedParts
                                ? "\u5DF2\u6536\u5230\u540C UUID \u7684\u8BBE\u5907\u4FE1\u53F7\uFF0C\u4F46 Major/Minor \u662F ".concat(mismatchedParts.observedMajor, "/").concat(mismatchedParts.observedMinor, "\uFF0C\u672C\u6B21\u7B7E\u5230\u767B\u8BB0\u4E3A ").concat(mismatchedParts.expectedMajor, "/").concat(mismatchedParts.expectedMinor, "\u3002\u8BF7\u7BA1\u7406\u5458\u6838\u5BF9\u8BBE\u5907\u53C2\u6570\u3002")
                                : '未收到本次签到设备的匹配信号。请靠近管理员，确认设备正在广播且手机蓝牙、定位已开启；即将继续查找。';
                            _this.setData({ signalStatus: 'not_found', signalMessage: signalMessage });
                            _this.scanRetryTimer = setTimeout(function () {
                                _this.scanRetryTimer = null;
                                if (!_this.pageVisible)
                                    return;
                                var open = items.filter(function (item) { return !item.record && Date.now() <= Date.parse(item.closesAt); });
                                if (open.length)
                                    void _this.startBeaconSearch(open);
                                else
                                    void _this.loadCheckin();
                            }, 8000);
                        }, 12000);
                        return [3 /*break*/, 5];
                    case 4:
                        _a = _b.sent();
                        if (version !== this.scanVersion)
                            return [2 /*return*/];
                        this.stopBeaconSearch();
                        this.setData({ signalStatus: 'error', signalMessage: '无法扫描附近设备。请检查蓝牙和定位权限后重试。' });
                        return [3 /*break*/, 5];
                    case 5: return [2 /*return*/];
                }
            });
        });
    },
    retrySignal: function () { if (!this.data.claimRequired)
        void this.loadCheckin(); },
    closeClaim: function () { this.setData({ claimVisible: false }); },
    onClaimed: function () { this.setData({ claimVisible: false }); void this.loadIdentity(); },
    goCheckin: function () {
        return __awaiter(this, void 0, void 0, function () {
            var observed, beacon, response, record, error_2;
            var _a;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        if (this.data.claimRequired)
                            return [2 /*return*/, this.setData({ claimVisible: true })];
                        observed = this.observedBeacon;
                        if (!observed || observed.sessionId !== ((_a = this.data.currentCheckin) === null || _a === void 0 ? void 0 : _a.id))
                            return [2 /*return*/, wx.navigateTo({ url: '/pages/checkin/index' })];
                        if (Date.now() - observed.at > 20000) {
                            this.observedBeacon = null;
                            this.setData({ signalStatus: 'searching', signalMessage: '设备信号已过期，正在重新查找…' });
                            return [2 /*return*/, this.retrySignal()];
                        }
                        if (this.data.checkinBusy)
                            return [2 /*return*/];
                        this.observedBeacon = null;
                        this.setData({ checkinBusy: true, checkinResult: '' });
                        _b.label = 1;
                    case 1:
                        _b.trys.push([1, 4, 5, 6]);
                        beacon = observed.beacon;
                        return [4 /*yield*/, (0, cloud_1.callCommand)('identity', { command: 'checkin.submit', sessionId: observed.sessionId, uuid: beacon.uuid, major: beacon.major, minor: beacon.minor, rssi: beacon.rssi })];
                    case 2:
                        response = _b.sent();
                        record = resultFrom(response);
                        return [4 /*yield*/, this.loadCheckin()];
                    case 3:
                        _b.sent();
                        this.setData({ checkinResult: record.status === 'on_time' ? '签到成功，已记录为准时。' : '签到成功，已记录为迟到。' });
                        return [3 /*break*/, 6];
                    case 4:
                        error_2 = _b.sent();
                        this.setData({ checkinResult: error_2 instanceof Error ? error_2.message : '签到未完成，请重试。' });
                        void this.loadCheckin();
                        return [3 /*break*/, 6];
                    case 5:
                        this.setData({ checkinBusy: false });
                        return [7 /*endfinally*/];
                    case 6: return [2 /*return*/];
                }
            });
        });
    },
});
