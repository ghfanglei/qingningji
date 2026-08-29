export function canSubmitTask(input: { text: string; link: string; uploadedFiles: number; pendingUploads: number }) {
  return input.pendingUploads === 0 && Boolean(input.text.trim() || input.link.trim() || input.uploadedFiles > 0);
}

type TaskFileRule = { fileTypes: string; maxFileSizeMb: number };
type TaskUploadFile = { name: string; size: number };
type FileValidation = { valid: true } | { valid: false; error: string };

const extensionRules: Array<{ label: string; extensions: string[] }> = [
  { label: 'PDF', extensions: ['pdf'] },
  { label: 'Word', extensions: ['doc', 'docx'] },
  { label: '图片', extensions: ['jpg', 'jpeg', 'png'] },
];

export function validateTaskUploadFile(file: TaskUploadFile, rule: TaskFileRule): FileValidation {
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
