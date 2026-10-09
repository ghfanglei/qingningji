"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.canSubmitTask = canSubmitTask;
exports.validateTaskUploadFile = validateTaskUploadFile;
function canSubmitTask(input) {
    return input.pendingUploads === 0 && Boolean(input.text.trim() || input.link.trim() || input.uploadedFiles > 0);
}
var extensionRules = [
    { label: 'PDF', extensions: ['pdf'] },
    { label: 'Word', extensions: ['doc', 'docx'] },
    { label: '图片', extensions: ['jpg', 'jpeg', 'png'] },
];
function validateTaskUploadFile(file, rule) {
    var _a;
    var extension = ((_a = file.name.split('.').pop()) === null || _a === void 0 ? void 0 : _a.toLowerCase()) || '';
    var allowedExtensions = extensionRules
        .filter(function (item) { return rule.fileTypes.includes(item.label); })
        .flatMap(function (item) { return item.extensions; });
    if (rule.fileTypes !== '不限制' && !allowedExtensions.includes(extension)) {
        return { valid: false, error: "\u4EC5\u652F\u6301 ".concat(rule.fileTypes, " \u6587\u4EF6\u3002") };
    }
    if (file.size > rule.maxFileSizeMb * 1024 * 1024) {
        return { valid: false, error: "\u5355\u4E2A\u6587\u4EF6\u4E0D\u80FD\u8D85\u8FC7 ".concat(rule.maxFileSizeMb, "MB\u3002") };
    }
    return { valid: true };
}
