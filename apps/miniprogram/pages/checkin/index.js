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
var resultFrom = function (response) { var _a; return (_a = response === null || response === void 0 ? void 0 : response.result) !== null && _a !== void 0 ? _a : response; };
var scanError = function (error) {
    var _a, _b;
    var message = String((_b = (_a = error === null || error === void 0 ? void 0 : error.errMsg) !== null && _a !== void 0 ? _a : error) !== null && _b !== void 0 ? _b : '');
    if (/11001|bluetooth/i.test(message))
        return '请打开手机蓝牙后重试。';
    if (/11002|location/i.test(message))
        return '请打开手机定位服务后重试。';
    if (/11000|unsupport/i.test(message))
        return '当前手机暂不支持 iBeacon 签到。';
    return '现场设备暂时无法检测，请稍后重试。';
};
Page({
    pageVisible: false,
    refreshTimer: null,
    scanHandler: null,
    scanTimer: null,
    scanVersion: 0,
    data: { items: [], loading: true, error: '', success: '', scanningId: '', submittingId: '', contentTop: 68,
        leaveSessionId: '', leaveReason: '', leaveImagePath: '', leaveError: '', leaveSubmitting: false },
    onLoad: function () {
        var menu = wx.getMenuButtonBoundingClientRect();
        this.setData({ contentTop: Math.max(68, menu.bottom + 16) });
    },
    onShow: function () { this.pageVisible = true; void this.load(); },
    onHide: function () { this.pageVisible = false; this.stopRefresh(); this.stopScan(); },
    onUnload: function () { this.pageVisible = false; this.stopRefresh(); this.stopScan(); },
    stopRefresh: function () { if (this.refreshTimer)
        clearTimeout(this.refreshTimer); this.refreshTimer = null; },
    scheduleRefresh: function () {
        var _this = this;
        this.stopRefresh();
        if (!this.pageVisible)
            return;
        this.refreshTimer = setTimeout(function () {
            _this.refreshTimer = null;
            if (_this.data.scanningId || _this.data.submittingId)
                _this.scheduleRefresh();
            else
                void _this.load();
        }, 30000);
    },
    load: function () {
        return __awaiter(this, void 0, void 0, function () {
            var response, current_1, items, _a;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        this.setData({ loading: true, error: '' });
                        _b.label = 1;
                    case 1:
                        _b.trys.push([1, 3, , 4]);
                        return [4 /*yield*/, (0, cloud_1.callCommand)('identity', { command: 'checkin.mine' })];
                    case 2:
                        response = _b.sent();
                        current_1 = Date.now();
                        items = resultFrom(response).map(function (item) {
                            var _a;
                            var ready = current_1 >= Date.parse(item.startsAt) && current_1 <= Date.parse(item.closesAt);
                            var leaveStatus = (_a = item.leave) === null || _a === void 0 ? void 0 : _a.status;
                            var statusText = item.record ? item.record.status === 'on_time' ? '已准时签到' : '已迟到签到' : leaveStatus === 'approved' ? '已请假' : leaveStatus === 'pending' ? '请假待审核' : current_1 < Date.parse(item.startsAt) ? '未开始' : current_1 > Date.parse(item.closesAt) ? '已结束' : item.device ? '可签到' : '设备暂不可用';
                            var statusTone = item.record ? item.record.status === 'on_time' ? 'complete' : 'late' : leaveStatus === 'approved' ? 'complete' : leaveStatus === 'pending' ? 'upcoming' : current_1 < Date.parse(item.startsAt) ? 'upcoming' : current_1 > Date.parse(item.closesAt) ? 'closed' : item.device ? 'ready' : 'unavailable';
                            var canCheckin = !item.record && leaveStatus !== 'approved' && ready && Boolean(item.device);
                            var leaveNote = leaveStatus === 'pending' ? current_1 > Date.parse(item.closesAt)
                                ? '请假申请已提交。签到已结束，请等待管理员审核。'
                                : canCheckin ? '请假申请已提交，等待管理员审核。签到开放期间仍可现场签到。'
                                    : '请假申请已提交，等待管理员审核。' : '';
                            return __assign(__assign({}, item), { statusText: statusText, statusTone: statusTone, canCheckin: canCheckin, leaveNote: leaveNote, canLeave: !item.record && !['pending', 'approved'].includes(leaveStatus !== null && leaveStatus !== void 0 ? leaveStatus : ''), startText: (0, date_time_1.formatLocalDateTime)(item.startsAt), closeText: (0, date_time_1.formatLocalDateTime)(item.closesAt), onTimeText: (0, date_time_1.formatLocalDateTime)(item.onTimeUntil), checkedText: item.record ? (0, date_time_1.formatLocalDateTime)(item.record.checkedAt, { seconds: true }) : '' });
                        }).sort(function (left, right) { return Number(Boolean(right.canCheckin)) - Number(Boolean(left.canCheckin)) || Date.parse(right.startsAt) - Date.parse(left.startsAt); });
                        this.setData({ items: items, loading: false });
                        this.scheduleRefresh();
                        return [3 /*break*/, 4];
                    case 3:
                        _a = _b.sent();
                        this.setData({ loading: false, error: '签到任务暂时无法读取，正在自动重试。' });
                        this.scheduleRefresh();
                        return [3 /*break*/, 4];
                    case 4: return [2 /*return*/];
                }
            });
        });
    },
    stopScan: function () {
        this.scanVersion += 1;
        if (this.scanTimer)
            clearTimeout(this.scanTimer);
        this.scanTimer = null;
        if (this.scanHandler)
            wx.offBeaconUpdate(this.scanHandler);
        this.scanHandler = null;
        wx.stopBeaconDiscovery({ fail: function () { } });
        this.setData({ scanningId: '' });
    },
    beginCheckin: function (event) {
        return __awaiter(this, void 0, void 0, function () {
            var sessionId, item, version, expected, mismatchedBeacon, cause_1;
            var _this = this;
            var _a;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        sessionId = String((_a = event.currentTarget.dataset.id) !== null && _a !== void 0 ? _a : '');
                        item = this.data.items.find(function (candidate) { return candidate.id === sessionId; });
                        if (!(item === null || item === void 0 ? void 0 : item.canCheckin) || !item.device || this.data.submittingId)
                            return [2 /*return*/];
                        this.stopScan();
                        version = this.scanVersion;
                        expected = item.device;
                        mismatchedBeacon = null;
                        this.setData({ scanningId: sessionId, error: '', success: '' });
                        _b.label = 1;
                    case 1:
                        _b.trys.push([1, 4, , 5]);
                        return [4 /*yield*/, new Promise(function (resolve, reject) { return wx.openBluetoothAdapter({ success: function () { return resolve(); }, fail: reject }); })];
                    case 2:
                        _b.sent();
                        if (version !== this.scanVersion)
                            return [2 /*return*/];
                        this.scanHandler = function (_a) {
                            var _b;
                            var beacons = _a.beacons;
                            var beacon = beacons.find(function (candidate) { return candidate.uuid.toLowerCase() === expected.uuid.toLowerCase() && Number(candidate.major) === expected.major && Number(candidate.minor) === expected.minor; });
                            if (!beacon) {
                                mismatchedBeacon = (_b = beacons.find(function (candidate) { return candidate.uuid.toLowerCase() === expected.uuid.toLowerCase(); })) !== null && _b !== void 0 ? _b : mismatchedBeacon;
                                return;
                            }
                            if (version !== _this.scanVersion)
                                return;
                            _this.stopScan();
                            _this.setData({ submittingId: sessionId });
                            void (0, cloud_1.callCommand)('identity', { command: 'checkin.submit', sessionId: sessionId, uuid: beacon.uuid, major: beacon.major, minor: beacon.minor, rssi: beacon.rssi }).then(function (response) {
                                var record = resultFrom(response);
                                _this.setData({ success: record.status === 'on_time' ? '签到成功，已记录为准时。' : '签到成功，已记录为迟到。' });
                                return _this.load();
                            }).catch(function (cause) { _this.setData({ error: cause instanceof Error ? cause.message : '签到未完成，请重试。' }); })
                                .finally(function () { return _this.setData({ submittingId: '' }); });
                        };
                        wx.onBeaconUpdate(this.scanHandler);
                        return [4 /*yield*/, new Promise(function (resolve, reject) { return wx.startBeaconDiscovery({ uuids: [expected.uuid], success: function () { return resolve(); }, fail: reject }); })];
                    case 3:
                        _b.sent();
                        if (version !== this.scanVersion)
                            return [2 /*return*/];
                        this.scanTimer = setTimeout(function () {
                            if (version !== _this.scanVersion)
                                return;
                            _this.stopScan();
                            var deviceName = expected.name ? "\u201C".concat(expected.name, "\u201D") : '本任务指定设备';
                            var error = mismatchedBeacon
                                ? "\u5DF2\u53D1\u73B0\u540C\u7EC4\u84DD\u7259\u8BBE\u5907\uFF0C\u4F46\u8BBE\u5907\u7F16\u53F7\u4E0D\u5339\u914D\u3002\u672C\u6B21\u5FC5\u987B\u4F7F\u7528".concat(deviceName, "\uFF0C\u8BF7\u8054\u7CFB\u7BA1\u7406\u5458\u6838\u5BF9\u8BBE\u5907\u3002")
                                : "\u672A\u53D1\u73B0".concat(deviceName, "\uFF0C\u8BF7\u9760\u8FD1\u6307\u5B9A\u8BBE\u5907\uFF0C\u5E76\u786E\u8BA4\u84DD\u7259\u3001\u5B9A\u4F4D\u5DF2\u5F00\u542F\u3002");
                            _this.setData({ error: error });
                        }, 15000);
                        return [3 /*break*/, 5];
                    case 4:
                        cause_1 = _b.sent();
                        if (version !== this.scanVersion)
                            return [2 /*return*/];
                        this.stopScan();
                        this.setData({ error: scanError(cause_1) });
                        return [3 /*break*/, 5];
                    case 5: return [2 /*return*/];
                }
            });
        });
    },
    cancelScan: function () { this.stopScan(); },
    openLeave: function (event) {
        var _a;
        var id = String((_a = event.currentTarget.dataset.id) !== null && _a !== void 0 ? _a : '');
        var item = this.data.items.find(function (candidate) { return candidate.id === id; });
        if (!(item === null || item === void 0 ? void 0 : item.canLeave))
            return;
        this.stopScan();
        this.setData({ leaveSessionId: id, leaveReason: '', leaveImagePath: '', leaveError: '' });
    },
    closeLeave: function () { if (!this.data.leaveSubmitting)
        this.setData({ leaveSessionId: '', leaveReason: '', leaveImagePath: '', leaveError: '' }); },
    onLeaveReason: function (event) { this.setData({ leaveReason: event.detail.value, leaveError: '' }); },
    chooseLeaveImage: function () {
        var _this = this;
        wx.chooseMedia({ count: 1, mediaType: ['image'], sourceType: ['album', 'camera'], success: function (_a) {
                var tempFiles = _a.tempFiles;
                var image = tempFiles[0];
                if (!image)
                    return;
                if (image.size > 5 * 1024 * 1024) {
                    _this.setData({ leaveError: '证明图片不能超过 5 MB。' });
                    return;
                }
                _this.setData({ leaveImagePath: image.tempFilePath, leaveError: '' });
            }, fail: function (cause) { if (!/cancel/i.test(String(cause.errMsg)))
                _this.setData({ leaveError: '图片选择失败，请重试。' }); } });
    },
    submitLeave: function () {
        return __awaiter(this, void 0, void 0, function () {
            var item, reason, extension, cloudPath, uploaded, _a;
            var _this = this;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        if (this.data.leaveSubmitting)
                            return [2 /*return*/];
                        item = this.data.items.find(function (candidate) { return candidate.id === _this.data.leaveSessionId; });
                        if (!(item === null || item === void 0 ? void 0 : item.canLeave))
                            return [2 /*return*/, this.setData({ leaveError: '当前签到无法提交请假，请刷新任务状态。' })];
                        reason = this.data.leaveReason.trim();
                        if (reason.length < 5 || reason.length > 500)
                            return [2 /*return*/, this.setData({ leaveError: '请填写 5 至 500 字的请假说明。' })];
                        if (!this.data.leaveImagePath)
                            return [2 /*return*/, this.setData({ leaveError: '请添加一张证明图片。' })];
                        this.setData({ leaveSubmitting: true, leaveError: '' });
                        _b.label = 1;
                    case 1:
                        _b.trys.push([1, 5, 6, 7]);
                        extension = /\.png$/i.test(this.data.leaveImagePath) ? 'png' : /\.webp$/i.test(this.data.leaveImagePath) ? 'webp' : 'jpg';
                        cloudPath = "checkin-leave/".concat(item.id, "/").concat(item.memberProfileId, "/").concat(Date.now(), "-").concat(Math.random().toString(36).slice(2), ".").concat(extension);
                        return [4 /*yield*/, (0, cloud_1.uploadCloudFile)({ cloudPath: cloudPath, filePath: this.data.leaveImagePath })];
                    case 2:
                        uploaded = _b.sent();
                        return [4 /*yield*/, (0, cloud_1.callCommand)('identity', { command: 'checkin.leave-submit', sessionId: item.id, reason: reason, proofFileId: uploaded.fileID })];
                    case 3:
                        _b.sent();
                        this.setData({ leaveSessionId: '', leaveReason: '', leaveImagePath: '', success: '请假申请已提交，等待管理员审核。' });
                        return [4 /*yield*/, this.load()];
                    case 4:
                        _b.sent();
                        return [3 /*break*/, 7];
                    case 5:
                        _a = _b.sent();
                        this.setData({ leaveError: '请假申请未提交成功，请检查网络后重试。' });
                        return [3 /*break*/, 7];
                    case 6:
                        this.setData({ leaveSubmitting: false });
                        return [7 /*endfinally*/];
                    case 7: return [2 /*return*/];
                }
            });
        });
    },
});
