import assert from 'node:assert/strict';
import test from 'node:test';
import { chinaTime, deadlineState, memberTaskStatus } from '../task-deadline.ts';

const dueAt = '2026-10-05T20:37:00.000Z';

test('an unsubmitted task closes after its due time when late submission is disabled', () => {
  const task = { status: 'not_submitted', dueAt, allowLate: false };
  assert.equal(deadlineState(task, Date.parse('2026-10-06T00:00:00Z')), 'closed');
  assert.equal(memberTaskStatus(task, Date.parse('2026-10-06T00:00:00Z')), '已截止');
});

test('a late task remains open only until its explicit late deadline', () => {
  const task = { status: 'not_submitted', dueAt, allowLate: true, lateDueAt: '2026-10-06T20:37:00Z' };
  assert.equal(memberTaskStatus(task, Date.parse('2026-10-06T00:00:00Z')), '延期提交中');
  assert.equal(memberTaskStatus(task, Date.parse('2026-10-07T00:00:00Z')), '已截止');
  assert.equal(memberTaskStatus({ ...task, lateDueAt: undefined }, Date.parse('2026-10-06T00:00:00Z')), '已截止');
});

test('UTC task dates display in China local time', () => {
  assert.match(chinaTime(dueAt), /2026\/10\/06.*04:37/);
});
