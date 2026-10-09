"use strict";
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
var web_login_1 = require("../../services/web-login");
function resultFrom(response) {
    var _a;
    return (_a = response === null || response === void 0 ? void 0 : response.result) !== null && _a !== void 0 ? _a : response;
}
Page({
    data: {
        loading: true,
        name: '', avatarText: '我', memberNo: '', organizationName: '', personTypeLabel: '', roleLabel: '', contentTop: 68,
        error: '', loginStatus: '', organizationId: '', canApply: false, applicationPurpose: '', feeAcknowledged: false, applicationStatus: '', applicationBusy: false, applicationDialogOpen: false, applicationError: '',
    },
    onLoad: function () { var menu = wx.getMenuButtonBoundingClientRect(); this.setData({ contentTop: Math.max(68, menu.bottom + 16) }); },
    onShow: function () { void this.loadIdentity(); },
    loadIdentity: function () {
        return __awaiter(this, void 0, void 0, function () {
            var session, _a, superAdminOrganization, organization, roleLabel, canApply, applications, _b, latest, error_1;
            var _c, _d, _e, _f, _g, _h;
            return __generator(this, function (_j) {
                switch (_j.label) {
                    case 0:
                        this.setData({ loading: true, error: '' });
                        _j.label = 1;
                    case 1:
                        _j.trys.push([1, 5, 6, 7]);
                        _a = resultFrom;
                        return [4 /*yield*/, (0, cloud_1.callCommand)('identity', { command: 'identity.session' })];
                    case 2:
                        session = _a.apply(void 0, [_j.sent()]);
                        superAdminOrganization = session.organizations.find(function (item) { var _a; return (_a = item.grants) === null || _a === void 0 ? void 0 : _a.some(function (grant) { return grant.role === 'super_admin'; }); });
                        organization = (_c = superAdminOrganization !== null && superAdminOrganization !== void 0 ? superAdminOrganization : session.organizations.find(function (item) { return item.memberProfileId; })) !== null && _c !== void 0 ? _c : session.organizations[0];
                        roleLabel = superAdminOrganization ? '超级管理员' : ((_d = organization === null || organization === void 0 ? void 0 : organization.grants) === null || _d === void 0 ? void 0 : _d.some(function (grant) { return grant.role === 'admin'; })) ? '管理员' : '';
                        canApply = Boolean((organization === null || organization === void 0 ? void 0 : organization.memberProfileId) && !roleLabel);
                        this.setData({
                            name: (organization === null || organization === void 0 ? void 0 : organization.memberName) || roleLabel,
                            avatarText: ((_e = organization === null || organization === void 0 ? void 0 : organization.memberName) === null || _e === void 0 ? void 0 : _e.slice(0, 1)) || (superAdminOrganization ? '超' : '我'),
                            memberNo: (_f = organization === null || organization === void 0 ? void 0 : organization.memberNo) !== null && _f !== void 0 ? _f : '',
                            organizationName: (_g = organization === null || organization === void 0 ? void 0 : organization.name) !== null && _g !== void 0 ? _g : '',
                            personTypeLabel: (organization === null || organization === void 0 ? void 0 : organization.personType) === 'student' ? '学生' : (organization === null || organization === void 0 ? void 0 : organization.personType) === 'employee' ? '员工' : '成员',
                            organizationId: (_h = organization === null || organization === void 0 ? void 0 : organization.id) !== null && _h !== void 0 ? _h : '',
                            canApply: canApply,
                            roleLabel: roleLabel,
                            applicationStatus: '', applicationDialogOpen: false,
                        });
                        if (!((organization === null || organization === void 0 ? void 0 : organization.id) && !roleLabel)) return [3 /*break*/, 4];
                        _b = resultFrom;
                        return [4 /*yield*/, (0, cloud_1.callCommand)('identity', { command: 'identity.manager-application.mine', organizationId: organization.id })];
                    case 3:
                        applications = _b.apply(void 0, [_j.sent()]);
                        latest = applications[0];
                        this.setData({ applicationStatus: (latest === null || latest === void 0 ? void 0 : latest.status) === 'pending' ? '管理员申请待超级管理员审核' : (latest === null || latest === void 0 ? void 0 : latest.status) === 'approved' ? canApply ? '管理员权限已停用，可重新申请' : '管理员申请已通过' : (latest === null || latest === void 0 ? void 0 : latest.status) === 'rejected' ? '上次管理员申请未通过，可重新提交' : '' });
                        _j.label = 4;
                    case 4: return [3 /*break*/, 7];
                    case 5:
                        error_1 = _j.sent();
                        this.setData({ error: (0, web_login_1.identityLoadError)(error_1) });
                        return [3 /*break*/, 7];
                    case 6:
                        this.setData({ loading: false });
                        return [7 /*endfinally*/];
                    case 7: return [2 /*return*/];
                }
            });
        });
    },
    scanWebLogin: function () {
        return __awaiter(this, void 0, void 0, function () {
            var result, error_2, message;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        this.setData({ loginStatus: '', error: '' });
                        _a.label = 1;
                    case 1:
                        _a.trys.push([1, 3, , 4]);
                        return [4 /*yield*/, (0, web_login_1.scanAndConfirmWebLogin)({
                                scan: function () { return wx.scanCode({ onlyFromCamera: true }); },
                                confirm: function () { return wx.showModal({ title: '确认网页登录', content: '确认后，当前微信账号将在扫码的网页上登录。', confirmText: '确认登录' }); },
                                submit: function (challengeId) { return (0, cloud_1.callCommand)('identity', { command: 'identity.confirm-web-login', challengeId: challengeId }); },
                            })];
                    case 2:
                        result = _a.sent();
                        if (result === 'confirmed')
                            this.setData({ loginStatus: '已确认，网页正在登录。' });
                        return [3 /*break*/, 4];
                    case 3:
                        error_2 = _a.sent();
                        message = (0, web_login_1.webLoginScanError)(error_2);
                        if (message)
                            this.setData({ error: message });
                        return [3 /*break*/, 4];
                    case 4: return [2 /*return*/];
                }
            });
        });
    },
    openApplication: function () {
        if (!this.data.canApply || this.data.applicationStatus === '管理员申请待超级管理员审核')
            return;
        this.setData({ applicationDialogOpen: true, applicationPurpose: '', feeAcknowledged: false, applicationError: '' });
    },
    closeApplication: function () {
        if (!this.data.applicationBusy)
            this.setData({ applicationDialogOpen: false, applicationError: '' });
    },
    onApplicationPurpose: function (event) { this.setData({ applicationPurpose: event.detail.value, applicationError: '' }); },
    onFeeAcknowledgement: function (event) { this.setData({ feeAcknowledged: event.detail.value.includes('acknowledged'), applicationError: '' }); },
    applyForManager: function () {
        return __awaiter(this, void 0, void 0, function () {
            var purpose, error_3;
            return __generator(this, function (_a) {
                switch (_a.label) {
                    case 0:
                        if (!this.data.applicationDialogOpen || this.data.applicationBusy)
                            return [2 /*return*/];
                        purpose = this.data.applicationPurpose.trim();
                        if (!this.data.organizationId || purpose.length < 4)
                            return [2 /*return*/, this.setData({ applicationError: '请填写至少 4 个字的管理用途。' })];
                        if (!this.data.feeAcknowledged)
                            return [2 /*return*/, this.setData({ applicationError: '请先确认已了解管理员功能可能需要付费。' })];
                        this.setData({ applicationBusy: true, applicationError: '' });
                        _a.label = 1;
                    case 1:
                        _a.trys.push([1, 3, 4, 5]);
                        return [4 /*yield*/, (0, cloud_1.callCommand)('identity', { command: 'identity.manager-application.submit', organizationId: this.data.organizationId, purpose: purpose, feeAcknowledged: true })];
                    case 2:
                        _a.sent();
                        this.setData({ applicationDialogOpen: false, applicationPurpose: '', feeAcknowledged: false, applicationStatus: '管理员申请待超级管理员审核' });
                        return [3 /*break*/, 5];
                    case 3:
                        error_3 = _a.sent();
                        this.setData({ applicationError: error_3 instanceof Error ? error_3.message : '申请提交失败，请稍后重试。' });
                        return [3 /*break*/, 5];
                    case 4:
                        this.setData({ applicationBusy: false });
                        return [7 /*endfinally*/];
                    case 5: return [2 /*return*/];
                }
            });
        });
    },
});
