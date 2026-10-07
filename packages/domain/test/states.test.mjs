import assert from 'node:assert/strict';
import test from 'node:test';

import {
  ATTENDANCE_STATUS,
  INTERACTION_STATUS,
  ROLE,
  TASK_STATUS,
  canTransitionAttendance,
  canTransitionInteraction,
  canTransitionTask,
  isEffectiveOn,
  isPermissionCode,
  isRole,
} from '../dist/index.js';

test('recognizes only the three approved platform roles', () => {
  assert.equal(isRole(ROLE.SUPER_ADMIN), true);
  assert.equal(isRole(ROLE.ADMIN), true);
  assert.equal(isRole(ROLE.MEMBER), true);
  assert.equal(isRole('recorder'), false);
});

test('allows normal attendance and reviewed late-sign transitions', () => {
  assert.equal(
    canTransitionAttendance(ATTENDANCE_STATUS.PENDING, ATTENDANCE_STATUS.CHECKED_IN),
    true,
  );
  assert.equal(
    canTransitionAttendance(ATTENDANCE_STATUS.LATE_PENDING_REVIEW, ATTENDANCE_STATUS.LATE),
    true,
  );
});

test('rejects a late-sign approval without a review state', () => {
  assert.equal(
    canTransitionAttendance(ATTENDANCE_STATUS.PENDING, ATTENDANCE_STATUS.LATE),
    false,
  );
});

test('requires an assisted interaction record to be confirmed by an administrator', () => {
  assert.equal(
    canTransitionInteraction(
      INTERACTION_STATUS.PENDING_CONFIRMATION,
      INTERACTION_STATUS.CONFIRMED,
    ),
    true,
  );
  assert.equal(
    canTransitionInteraction(INTERACTION_STATUS.REVOKED, INTERACTION_STATUS.CONFIRMED),
    false,
  );
});

test('allows a returned task to be submitted again', () => {
  assert.equal(canTransitionTask(TASK_STATUS.RETURNED, TASK_STATUS.SUBMITTED), true);
  assert.equal(canTransitionTask(TASK_STATUS.REVIEWED, TASK_STATUS.SUBMITTED), false);
});

test('recognizes only shared permission codes', () => {
  assert.equal(isPermissionCode('attendance.manage'), true);
  assert.equal(isPermissionCode('role.manage'), false);
});

test('evaluates effective date ranges inclusively', () => {
  assert.equal(isEffectiveOn('2026-09-01', '2026-09-01', '2026-09-30'), true);
  assert.equal(isEffectiveOn('2026-10-01', '2026-09-01', '2026-09-30'), false);
});
