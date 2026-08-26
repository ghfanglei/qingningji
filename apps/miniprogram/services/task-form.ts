export function canSubmitTask(input: { text: string; link: string; uploadedFiles: number; pendingUploads: number }) {
  return input.pendingUploads === 0 && Boolean(input.text.trim() || input.link.trim() || input.uploadedFiles > 0);
}
