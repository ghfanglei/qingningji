import assert from 'node:assert/strict';
import test from 'node:test';

import { createTaskWorkspaceGateway } from '../services/task-workspace.ts';

test('maps administrator task definition actions without forwarding forged workspace fields', async () => {
  const calls = [];
  const gateway = createTaskWorkspaceGateway(async (command, input) => {
    calls.push({ command, input });
    return { command, input };
  });

  await gateway.list();
  await gateway.create({
    id: 'task-a', organizationId: 'forged-org', managerId: 'forged-manager', name: '阅读反馈', dueAt: '2026-09-01T09:00:00Z',
    allowLate: true, participantIds: ['member-1'], fileTypes: 'PDF、Word', maxFileSizeMb: 20,
  });
  await gateway.update('task-a', { managerId: 'forged-manager', name: '阅读反馈（修订）' });
  await gateway.delete('task-a');

  assert.deepEqual(calls, [
    { command: 'task.list', input: {} },
    { command: 'task.create', input: { id: 'task-a', name: '阅读反馈', dueAt: '2026-09-01T09:00:00Z', allowLate: true, participantIds: ['member-1'], fileTypes: 'PDF、Word', maxFileSizeMb: 20 } },
    { command: 'task.update', input: { taskId: 'task-a', name: '阅读反馈（修订）' } },
    { command: 'task.delete', input: { taskId: 'task-a' } },
  ]);
});

test('maps administrator submission review actions to the shared task command endpoint', async () => {
  const calls = [];
  const gateway = createTaskWorkspaceGateway(async (command, input) => {
    calls.push({ command, input });
    return { command, input };
  });

  await gateway.listSubmissions();
  await gateway.review('submission-a', 92, '结构清晰');
  await gateway.returnForRework('submission-a', '请补充来源');

  assert.deepEqual(calls, [
    { command: 'task.submissions', input: {} },
    { command: 'task.review', input: { submissionId: 'submission-a', score: 92, memberVisibleFeedback: '结构清晰' } },
    { command: 'task.return', input: { submissionId: 'submission-a', memberVisibleFeedback: '请补充来源' } },
  ]);
});
