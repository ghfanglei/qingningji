import assert from 'node:assert/strict';
import test from 'node:test';

import { canSubmitTask, validateTaskUploadFile } from '../services/task-form.ts';

test('requires content and completed uploads before enabling task submission', () => {
  assert.equal(canSubmitTask({ text: '', link: '', uploadedFiles: 0, pendingUploads: 0 }), false);
  assert.equal(canSubmitTask({ text: '阅读反馈', link: '', uploadedFiles: 0, pendingUploads: 1 }), false);
  assert.equal(canSubmitTask({ text: '阅读反馈', link: '', uploadedFiles: 0, pendingUploads: 0 }), true);
});

test('accepts configured task file types within the single-file size limit', () => {
  assert.deepEqual(
    validateTaskUploadFile({ name: '阅读反馈.docx', size: 8 * 1024 * 1024 }, { fileTypes: 'PDF、Word', maxFileSizeMb: 20 }),
    { valid: true },
  );
});

test('rejects a task file with an unsupported type or excessive size', () => {
  assert.match(
    validateTaskUploadFile({ name: '视频.mp4', size: 1024 }, { fileTypes: 'PDF、Word', maxFileSizeMb: 20 }).error,
    /PDF、Word/,
  );
  assert.match(
    validateTaskUploadFile({ name: '报告.pdf', size: 21 * 1024 * 1024 }, { fileTypes: 'PDF、Word', maxFileSizeMb: 20 }).error,
    /20MB/,
  );
});
