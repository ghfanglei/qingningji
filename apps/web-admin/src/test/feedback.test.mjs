import assert from 'node:assert/strict';
import test from 'node:test';

import { feedbackHtml } from '../feedback.ts';

test('uses one accessible style for success, information, and errors', () => {
  assert.match(feedbackHtml('已导入 95 名人员', 'success'), /feedback--success.*role="status"/);
  assert.match(feedbackHtml('正在读取人员名册'), /feedback--info.*role="status"/);
  assert.match(feedbackHtml('<script>alert(1)</script>', 'error'), /role="alert"/);
  assert.doesNotMatch(feedbackHtml('<script>alert(1)</script>', 'error'), /<script>/);
});
