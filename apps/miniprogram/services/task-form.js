"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.canSubmitTask = canSubmitTask;
exports.validateTaskUploadFile = validateTaskUploadFile;
function canSubmitTask(input) {
    return input.pendingUploads === 0 && Boolean(input.text.trim() || input.link.trim() || input.uploadedFiles > 0);
}
const extensionRules = [
    { label: 'PDF', extensions: ['pdf'] },
    { label: 'Word', extensions: ['doc', 'docx'] },
    { label: '图片', extensions: ['jpg', 'jpeg', 'png'] },
];
function validateTaskUploadFile(file, rule) {
    const extension = file.name.split('.').pop()?.toLowerCase() || '';
    const allowedExtensions = extensionRules
        .filter((item) => rule.fileTypes.includes(item.label))
        .flatMap((item) => item.extensions);
    if (rule.fileTypes !== '不限制' && !allowedExtensions.includes(extension)) {
        return { valid: false, error: `仅支持 ${rule.fileTypes} 文件。` };
    }
    if (file.size > rule.maxFileSizeMb * 1024 * 1024) {
        return { valid: false, error: `单个文件不能超过 ${rule.maxFileSizeMb}MB。` };
    }
    return { valid: true };
}
