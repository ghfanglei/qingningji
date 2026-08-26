import assert from 'node:assert/strict';
import test from 'node:test';

import { canSubmitTask } from '../services/task-form.ts';

test('requires content and completed uploads before enabling task submission', () => {
  assert.equal(canSubmitTask({ text: '', link: '', uploadedFiles: 0, pendingUploads: 0 }), false);
  assert.equal(canSubmitTask({ text: '阅读反馈', link: '', uploadedFiles: 0, pendingUploads: 1 }), false);
  assert.equal(canSubmitTask({ text: '阅读反馈', link: '', uploadedFiles: 0, pendingUploads: 0 }), true);
});
