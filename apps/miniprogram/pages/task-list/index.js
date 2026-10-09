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
var identity_access_1 = require("../../services/identity-access");
var date_time_1 = require("../../services/date-time");
var stateLabel = { not_submitted: '待提交', submitted: '待评分', late: '已迟交，待评分', returned: '需修改', reviewed: '已评分' };
var displayTime = function (value) { return (0, date_time_1.formatLocalDateTime)(value, { year: true }); };
Page({
    data: { tasks: [], workspaces: [], workspaceIndex: 0, loading: true, error: '', claimRequired: false, claimVisible: false, contentTop: 68 },
    onLoad: function () { var menu = wx.getMenuButtonBoundingClientRect(); this.setData({ contentTop: Math.max(68, menu.bottom + 16) }); },
    onShow: function () { this.loadTasks(); },
    loadTasks: function () {
        return __awaiter(this, void 0, void 0, function () {
            var sessionResponse, session, claimRequired, workspaces, workspaceIndex, selected, response, result, _a;
            var _b, _c, _d;
            return __generator(this, function (_e) {
                switch (_e.label) {
                    case 0:
                        this.setData({ loading: true, error: '' });
                        _e.label = 1;
                    case 1:
                        _e.trys.push([1, 4, , 5]);
                        return [4 /*yield*/, (0, cloud_1.callCommand)('identity', { command: 'identity.session' })];
                    case 2:
                        sessionResponse = _e.sent();
                        session = ((_b = sessionResponse.result) !== null && _b !== void 0 ? _b : sessionResponse);
                        claimRequired = (0, identity_access_1.needsRosterClaim)(session.organizations);
                        workspaces = ((_c = session.organizations) !== null && _c !== void 0 ? _c : []).flatMap(function (organization) {
                            var _a;
                            return ((_a = organization.memberWorkspaces) !== null && _a !== void 0 ? _a : [])
                                .filter(function (profile) { return profile.managerId; })
                                .map(function (profile) { var _a; return ({ organizationId: organization.id, managerId: profile.managerId, label: "".concat(organization.name || organization.id, " \u00B7 ").concat(((_a = profile.groups) === null || _a === void 0 ? void 0 : _a.join('、')) || '未分组', " \u00B7 ").concat(profile.memberNo) }); });
                        });
                        if (!workspaces.length)
                            return [2 /*return*/, this.setData({ tasks: [], workspaces: workspaces, claimRequired: claimRequired, loading: false })];
                        workspaceIndex = Math.min(this.data.workspaceIndex, workspaces.length - 1);
                        selected = workspaces[workspaceIndex];
                        return [4 /*yield*/, (0, cloud_1.callCommand)('task', { command: 'task.mine', organizationId: selected.organizationId, managerId: selected.managerId })];
                    case 3:
                        response = _e.sent();
                        result = (_d = response.result) !== null && _d !== void 0 ? _d : [];
                        this.setData({ workspaces: workspaces, workspaceIndex: workspaceIndex, claimRequired: false, tasks: result.slice().sort(function (left, right) { return String(right.createdAt || right.dueAt || '').localeCompare(String(left.createdAt || left.dueAt || '')); }).map(function (item) {
                                var _a;
                                var cutoff = String(item.allowLate && item.lateDueAt ? item.lateDueAt : item.dueAt || '');
                                var closed = cutoff && Date.now() > new Date(cutoff).getTime();
                                return __assign(__assign({}, item), { statusText: closed && item.status === 'not_submitted' ? '已截止' : (_a = stateLabel[String(item.status)]) !== null && _a !== void 0 ? _a : '已提交', statusTone: closed && item.status === 'not_submitted' ? 'closed' : item.status === 'returned' ? 'returned' : item.status === 'reviewed' ? 'complete' : item.status === 'not_submitted' ? 'ready' : 'pending', displayDueAt: displayTime(item.dueAt), displayLateDueAt: item.lateDueAt ? displayTime(item.lateDueAt) : '', canOpenSubmission: !closed && (item.status === 'not_submitted' || item.status === 'returned'), attachments: (item.attachmentFileIds || []).map(function (fileId, index) { return ({ fileId: fileId, name: (item.attachmentFileNames || [])[index] || "\u9644\u4EF6 ".concat(index + 1) }); }) });
                            }), loading: false });
                        return [3 /*break*/, 5];
                    case 4:
                        _a = _e.sent();
                        this.setData({ loading: false, error: '暂时无法加载任务，请稍后再试。' });
                        return [3 /*break*/, 5];
                    case 5: return [2 /*return*/];
                }
            });
        });
    },
    openClaim: function () { this.setData({ claimVisible: true }); },
    closeClaim: function () { this.setData({ claimVisible: false }); },
    onClaimed: function () { this.setData({ claimVisible: false }); void this.loadTasks(); },
    selectWorkspace: function (event) { this.setData({ workspaceIndex: Number(event.detail.value) }); void this.loadTasks(); },
    openSubmission: function (event) {
        var workspace = this.data.workspaces[this.data.workspaceIndex];
        wx.navigateTo({ url: "/pages/task-submit/index?taskId=".concat(encodeURIComponent(String(event.currentTarget.dataset.taskId)), "&organizationId=").concat(encodeURIComponent(workspace.organizationId), "&managerId=").concat(encodeURIComponent(workspace.managerId)) });
    },
    openAttachment: function (event) {
        return __awaiter(this, void 0, void 0, function () {
            var fileID, workspace, response, url, downloaded, _a;
            var _b;
            return __generator(this, function (_c) {
                switch (_c.label) {
                    case 0:
                        fileID = String(event.currentTarget.dataset.fileId || '');
                        if (!fileID)
                            return [2 /*return*/];
                        _c.label = 1;
                    case 1:
                        _c.trys.push([1, 5, 6, 7]);
                        wx.showLoading({ title: '正在打开附件' });
                        workspace = this.data.workspaces[this.data.workspaceIndex];
                        return [4 /*yield*/, (0, cloud_1.callCommand)('task', { command: 'task.attachment-url', fileId: fileID, organizationId: workspace.organizationId, managerId: workspace.managerId })];
                    case 2:
                        response = _c.sent();
                        url = String(((_b = response === null || response === void 0 ? void 0 : response.result) === null || _b === void 0 ? void 0 : _b.url) || '');
                        if (!url)
                            throw new Error('No attachment URL.');
                        return [4 /*yield*/, wx.downloadFile({ url: url })];
                    case 3:
                        downloaded = _c.sent();
                        return [4 /*yield*/, wx.openDocument({ filePath: downloaded.tempFilePath, showMenu: true })];
                    case 4:
                        _c.sent();
                        return [3 /*break*/, 7];
                    case 5:
                        _a = _c.sent();
                        wx.showToast({ title: '附件暂时无法打开', icon: 'none' });
                        return [3 /*break*/, 7];
                    case 6:
                        wx.hideLoading();
                        return [7 /*endfinally*/];
                    case 7: return [2 /*return*/];
                }
            });
        });
    },
});
