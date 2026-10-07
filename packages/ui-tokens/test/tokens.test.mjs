import assert from 'node:assert/strict';
import test from 'node:test';

import { ATTENDANCE_STATUS_LABEL, QINGNING_COLORS, QINGNING_TOKENS } from '../dist/index.js';

test('provides the shared lime visual foundation', () => {
  assert.equal(QINGNING_COLORS.primary, '#9EDB23');
  assert.equal(QINGNING_TOKENS.radius.card, 16);
});

test('provides understandable attendance labels for both clients', () => {
  assert.equal(ATTENDANCE_STATUS_LABEL.checked_in, '已签到');
  assert.equal(ATTENDANCE_STATUS_LABEL.late_pending_review, '补签待审核');
});
