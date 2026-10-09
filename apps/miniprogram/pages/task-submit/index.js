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
var task_form_1 = require("../../services/task-form");
var task_form_2 = require("../../services/task-form");
var cloud_1 = require("../../services/cloud");
var fileRule = { fileTypes: '不限制', maxFileSizeMb: 20 };
Page({
    data: { taskId: '', organizationId: '', managerId: '', taskName: '任务提交', taskReady: false, text: '', link: '', uploadedFiles: 0, pendingUploads: 0, uploadedFileName: '', uploadedFileIds: [], canSubmit: false, submitting: false, error: '', fileRule: fileRule, contentTop: 68 },
    onLoad: function (options) {
        return __awaiter(this, void 0, void 0, function () {
            var menu, taskId, organizationId, managerId, response, tasks, task, _a;
            var _b;
            return __generator(this, function (_c) {
                switch (_c.label) {
                    case 0:
                        menu = wx.getMenuButtonBoundingClientRect();
                        this.setData({ contentTop: Math.max(68, menu.bottom + 16) });
                        taskId = options.taskId ? decodeURIComponent(options.taskId) : '';
                        if (!taskId)
                            return [2 /*return*/, this.setData({ error: '未指定任务，请从“我的任务”进入。' })];
                        organizationId = options.organizationId ? decodeURIComponent(options.organizationId) : '';
                        managerId = options.managerId ? decodeURIComponent(options.managerId) : '';
                        this.setData({ taskId: taskId, organizationId: organizationId, managerId: managerId });
                        _c.label = 1;
                    case 1:
                        _c.trys.push([1, 3, , 4]);
                        return [4 /*yield*/, (0, cloud_1.callCommand)('task', { command: 'task.mine', organizationId: organizationId, managerId: managerId })];
                    case 2:
                        response = _c.sent();
                        tasks = (_b = response.result) !== null && _b !== void 0 ? _b : [];
                        task = tasks.find(function (item) { return item.taskId === taskId; });
                        if (!task)
                            throw new Error('Task not found.');
                        this.setData({ taskName: task.name || '任务提交', taskReady: true, fileRule: { fileTypes: task.fileTypes || '不限制', maxFileSizeMb: task.maxFileSizeMb || 20 } });
                        return [3 /*break*/, 4];
                    case 3:
                        _a = _c.sent();
                        this.setData({ error: '暂时无法读取任务要求，请返回任务列表重试。' });
                        return [3 /*break*/, 4];
                    case 4: return [2 /*return*/];
                }
            });
        });
    },
    goBack: function () { wx.navigateBack(); },
    onInput: function (event) {
        var _a;
        var patch = (_a = {}, _a[event.currentTarget.dataset.field] = event.detail.value, _a);
        this.setData(__assign(__assign({}, patch), { canSubmit: (0, task_form_1.canSubmitTask)(__assign(__assign({}, this.data), patch)) }));
    },
    chooseFile: function () {
        var _this = this;
        wx.chooseMessageFile({
            count: 1,
            type: 'file',
            success: function (_a) { return __awaiter(_this, [_a], void 0, function (_b) {
                var file, validation, uploaded, _c;
                var tempFiles = _b.tempFiles;
                return __generator(this, function (_d) {
                    switch (_d.label) {
                        case 0:
                            file = tempFiles[0];
                            if (!file)
                                return [2 /*return*/];
                            validation = (0, task_form_2.validateTaskUploadFile)(file, this.data.fileRule);
                            if (!validation.valid)
                                return [2 /*return*/, this.setData({ error: validation.error })];
                            this.setData({ pendingUploads: 1, error: '' });
                            _d.label = 1;
                        case 1:
                            _d.trys.push([1, 3, , 4]);
                            return [4 /*yield*/, (0, cloud_1.uploadCloudFile)({ cloudPath: "task-submissions/".concat(this.data.taskId, "/").concat(Date.now(), "-").concat(file.name.replace(/[\\/:*?"<>|]/g, '_')), filePath: file.path })];
                        case 2:
                            uploaded = _d.sent();
                            this.setData({ uploadedFiles: 1, pendingUploads: 0, uploadedFileName: file.name, uploadedFileIds: [uploaded.fileID], canSubmit: (0, task_form_1.canSubmitTask)(__assign(__assign({}, this.data), { uploadedFiles: 1, pendingUploads: 0 })) });
                            return [3 /*break*/, 4];
                        case 3:
                            _c = _d.sent();
                            this.setData({ pendingUploads: 0, error: '文件上传未完成，请检查网络后重试。' });
                            return [3 /*break*/, 4];
                        case 4: return [2 /*return*/];
                    }
                });
            }); },
        });
    },
    submit: function () {
        return __awaiter(this, void 0, void 0, function () {
            var _a;
            return __generator(this, function (_b) {
                switch (_b.label) {
                    case 0:
                        if (!this.data.canSubmit || !this.data.taskReady || this.data.submitting)
                            return [2 /*return*/];
                        this.setData({ submitting: true, error: '' });
                        _b.label = 1;
                    case 1:
                        _b.trys.push([1, 3, 4, 5]);
                        return [4 /*yield*/, (0, cloud_1.callCommand)('task', { command: 'task.submit', organizationId: this.data.organizationId, managerId: this.data.managerId, taskId: this.data.taskId, content: this.data.text.trim(), link: this.data.link.trim(), fileIds: this.data.uploadedFileIds })];
                    case 2:
                        _b.sent();
                        wx.showToast({ title: '已提交' });
                        wx.navigateBack();
                        return [3 /*break*/, 5];
                    case 3:
                        _a = _b.sent();
                        this.setData({ error: '提交未完成，请检查任务要求和网络后重试。' });
                        return [3 /*break*/, 5];
                    case 4:
                        this.setData({ submitting: false });
                        return [7 /*endfinally*/];
                    case 5: return [2 /*return*/];
                }
            });
        });
    },
});
