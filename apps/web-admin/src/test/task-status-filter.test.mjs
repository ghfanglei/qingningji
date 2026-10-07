import assert from 'node:assert/strict';
import test from 'node:test';
import { matchesTaskStatus } from '../task-status-filter.ts';

test('filters task participants by missing, submitted, late and review state', () => {
  const onTime = { status: 'submitted', late: false };
  const late = { status: 'late', late: true };
  const reviewed = { status: 'reviewed', late: true };
  assert.equal(matchesTaskStatus(undefined, 'missing'), true);
  assert.equal(matchesTaskStatus(undefined, 'submitted'), false);
  assert.equal(matchesTaskStatus(onTime, 'submitted'), true);
  assert.equal(matchesTaskStatus(late, 'late'), true);
  assert.equal(matchesTaskStatus(reviewed, 'late'), true);
  assert.equal(matchesTaskStatus(reviewed, 'reviewed'), true);
  assert.equal(matchesTaskStatus(onTime, 'awaiting_review'), true);
  assert.equal(matchesTaskStatus(reviewed, 'awaiting_review'), false);
});
