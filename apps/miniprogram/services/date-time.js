"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.formatLocalDateTime = formatLocalDateTime;
var twoDigits = function (value) { return String(value).padStart(2, '0'); };
function formatLocalDateTime(value, options) {
    if (options === void 0) { options = {}; }
    var date = new Date(String(value !== null && value !== void 0 ? value : ''));
    if (Number.isNaN(date.getTime()))
        return '未设置';
    var day = options.year
        ? "".concat(date.getFullYear(), "/").concat(twoDigits(date.getMonth() + 1), "/").concat(twoDigits(date.getDate()))
        : "".concat(date.getMonth() + 1, "\u6708").concat(date.getDate(), "\u65E5");
    var clock = "".concat(twoDigits(date.getHours()), ":").concat(twoDigits(date.getMinutes()));
    return "".concat(day, " ").concat(clock).concat(options.seconds ? ":".concat(twoDigits(date.getSeconds())) : '');
}
