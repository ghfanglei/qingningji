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
exports.challengeIdFromScan = challengeIdFromScan;
exports.scanAndConfirmWebLogin = scanAndConfirmWebLogin;
exports.webLoginScanError = webLoginScanError;
exports.identityLoadError = identityLoadError;
function challengeIdFromScan(value) {
    var match = /^qingningji-web-login:([A-Za-z0-9_-]{8,})$/.exec(value.trim());
    return match === null || match === void 0 ? void 0 : match[1];
}
function scanAndConfirmWebLogin(_a) {
    return __awaiter(this, arguments, void 0, function (_b) {
        var scanned, challengeId, response, result;
        var _c;
        var scan = _b.scan, confirm = _b.confirm, submit = _b.submit;
        return __generator(this, function (_d) {
            switch (_d.label) {
                case 0: return [4 /*yield*/, scan()];
                case 1:
                    scanned = _d.sent();
                    challengeId = challengeIdFromScan(scanned.result);
                    if (!challengeId)
                        throw new Error('INVALID_WEB_LOGIN_QR');
                    return [4 /*yield*/, confirm()];
                case 2:
                    if (!(_d.sent()).confirm)
                        return [2 /*return*/, 'cancelled'];
                    return [4 /*yield*/, submit(challengeId)];
                case 3:
                    response = _d.sent();
                    result = (_c = response === null || response === void 0 ? void 0 : response.result) !== null && _c !== void 0 ? _c : response;
                    if ((result === null || result === void 0 ? void 0 : result.status) !== 'confirmed')
                        throw new Error('WEB_LOGIN_CONFIRM_FAILED');
                    return [2 /*return*/, 'confirmed'];
            }
        });
    });
}
function cloudError(error) {
    var _a, _b, _c;
    var value = error;
    var message = error instanceof Error ? error.message : String((_b = (_a = value === null || value === void 0 ? void 0 : value.errMsg) !== null && _a !== void 0 ? _a : error) !== null && _b !== void 0 ? _b : '');
    var code = (_c = value === null || value === void 0 ? void 0 : value.errCode) !== null && _c !== void 0 ? _c : value === null || value === void 0 ? void 0 : value.code;
    return { message: message, suffix: typeof code === 'number' || (typeof code === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(code)) ? "\uFF08\u9519\u8BEF\u7801 ".concat(code, "\uFF09") : '' };
}
function webLoginScanError(error) {
    var _a = cloudError(error), message = _a.message, suffix = _a.suffix;
    var detail = "".concat(message, " ").concat(suffix);
    if (/cancel/i.test(message))
        return '';
    if (message === 'INVALID_WEB_LOGIN_QR')
        return '这不是青柠集网页登录二维码。';
    if (/-601012|resourceAppid|cloudbase_auth|shared environment/i.test(detail))
        return '共享云环境授权失败，请联系管理员检查环境共享设置。';
    if (/INVALID_ENV|environment not found|no cloud environment/i.test(message))
        return '小程序未关联云开发环境，请联系管理员检查环境配置。';
    if (/Login QR has expired|already been used/i.test(message))
        return '网页二维码已失效，请刷新网页后重新扫码。';
    return "\u7F51\u9875\u767B\u5F55\u786E\u8BA4\u5931\u8D25".concat(suffix, "\uFF0C\u5C0F\u7A0B\u5E8F\u672A\u80FD\u8FDE\u63A5\u8EAB\u4EFD\u670D\u52A1\u3002");
}
function identityLoadError(error) {
    var _a = cloudError(error), message = _a.message, suffix = _a.suffix;
    var detail = "".concat(message, " ").concat(suffix);
    if (/-601012|resourceAppid|cloudbase_auth|shared environment/i.test(detail))
        return '微信身份读取失败：共享云环境授权未通过';
    if (/INVALID_ENV|environment not found|no cloud environment/i.test(message))
        return '微信身份读取失败：小程序未关联云开发环境';
    if (/trusted WeChat identity|OPENID/i.test(message))
        return '微信身份读取失败：云端未收到微信身份';
    return "\u5FAE\u4FE1\u8EAB\u4EFD\u8BFB\u53D6\u5931\u8D25".concat(suffix, "\uFF0C\u8BF7\u68C0\u67E5\u4E91\u73AF\u5883\u8FDE\u63A5");
}
