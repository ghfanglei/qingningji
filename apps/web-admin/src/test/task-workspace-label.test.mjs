import assert from 'node:assert/strict';
import test from 'node:test';
import { taskWorkspaceLabels } from '../task-workspace-label.ts';
test('labels include manager and group', () => {
  assert.deepEqual(taskWorkspaceLabels([{ organizationName: 'School', managerName: 'Teacher', groups: ['A'] }]), ['School / Teacher / A']);
});
test('unnamed spaces remain distinct', () => {
  const labels = taskWorkspaceLabels([{ organizationName: 'School', groups: [] }, { organizationName: 'School', groups: [] }]);
  assert.equal(new Set(labels).size, 2);
});
