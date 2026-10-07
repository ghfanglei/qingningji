import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

import { canSubmitTask, validateTaskUploadFile } from '../services/task-form.ts';

const submitPage = await readFile(new URL('../pages/task-submit/index.ts', import.meta.url), 'utf8');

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

test('submits member work through the trusted task member command contract', () => {
  assert.match(submitPage, /command: 'task\.submit'/);
  assert.match(submitPage, /content: this\.data\.text/);
  assert.match(submitPage, /fileIds: this\.data\.uploadedFileIds/);
});
