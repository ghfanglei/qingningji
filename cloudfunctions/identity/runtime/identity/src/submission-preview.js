"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.fileExtension = fileExtension;
exports.previewKind = previewKind;
exports.extractFileText = extractFileText;
function fileExtension(fileId, name = '') {
    const source = name || decodeURIComponent(fileId.split('?')[0].split('/').pop() ?? '');
    return source.match(/\.([a-z0-9]+)$/i)?.[1].toLowerCase() ?? '';
}
function previewKind(extension) {
    if (['docx', 'pdf', 'txt'].includes(extension))
        return 'document';
    if (['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(extension))
        return 'embedded';
    return 'unsupported';
}
async function extractFileText(fileId, extension, downloadFile) {
    if (!['docx', 'pdf', 'txt'].includes(extension))
        return '';
    const result = await downloadFile({ fileID: fileId });
    const content = result.fileContent;
    if (!Buffer.isBuffer(content) || content.length > 5 * 1024 * 1024)
        throw new Error('附件内容无法预览。');
    if (extension === 'txt')
        return content.toString('utf8').slice(0, 60000);
    if (extension === 'docx') {
        const mammothModule = await Promise.resolve().then(() => require('mammoth'));
        const mammoth = mammothModule.default ?? mammothModule;
        return (await mammoth.extractRawText({ buffer: content })).value.slice(0, 60000);
    }
    const pdfModule = await Promise.resolve().then(() => require('pdf-parse/lib/pdf-parse.js'));
    const pdf = (pdfModule.default ?? pdfModule);
    return (await pdf(content)).text.slice(0, 60000);
}
