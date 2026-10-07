import assert from 'node:assert/strict';
import test from 'node:test';

import { createCloudBaseTaskRepository } from '../src/cloudbase-repository.ts';
import { createMemoryCloudDatabase } from './support/memory-cloud-database.mjs';

function task(overrides = {}) {
  return {
    id: 'task-a', organizationId: 'org-1', managerId: 'manager-a', name: '阅读反馈', dueAt: '2026-09-01T09:00:00Z', allowLate: true, participantIds: ['member-1', 'member-2'], ...overrides,
  };
}

test('replaces a persisted task participant snapshot without leaving stale assignments', async () => {
  const database = createMemoryCloudDatabase();
  const repository = createCloudBaseTaskRepository({ database });
  await repository.saveTask(task());
  await repository.saveTask(task({ participantIds: ['member-2', 'member-3'] }));

  assert.deepEqual((await repository.getTask('task-a'))?.participantIds, ['member-2', 'member-3']);
  assert.deepEqual(await repository.listTasksForMember('member-1'), []);
  assert.deepEqual((await repository.listTasksForMember('member-3')).map((item) => item.id), ['task-a']);
});

test('publishes and deletes a task for 200 members without a 100-operation transaction', async () => {
  const base = createMemoryCloudDatabase();
  const database = {
    collection: base.collection,
    async runTransaction() { throw new Error('Publishing must not use one large transaction.'); },
  };
  const repository = createCloudBaseTaskRepository({ database });
  const participantIds = Array.from({ length: 200 }, (_, index) => `member-${index + 1}`);
  await repository.saveTask(task({ participantIds }));
  assert.equal((await repository.getTask('task-a'))?.participantIds.length, 200);
  assert.deepEqual((await repository.listTasksForMember('member-200')).map((item) => item.id), ['task-a']);
  const changedIds = [...participantIds.slice(20), ...Array.from({ length: 20 }, (_, index) => `member-new-${index + 1}`)];
  await repository.saveTask(task({ participantIds: changedIds }));
  assert.deepEqual(await repository.listTasksForMember('member-1'), []);
  assert.deepEqual((await repository.listTasksForMember('member-new-20')).map((item) => item.id), ['task-a']);
  assert.equal(await repository.deleteTask({ organizationId: 'org-1', managerId: 'manager-a', taskId: 'task-a' }), true);
  assert.deepEqual(await repository.listTasksForMember('member-200'), []);
});

test('keeps a partly written task hidden and can resume publishing it', async () => {
  const base = createMemoryCloudDatabase();
  let failMember = 'member-17';
  const database = {
    ...base,
    collection(name) {
      const collection = base.collection(name);
      if (name !== 'taskParticipants') return collection;
      return {
        ...collection,
        doc(id) {
          const document = collection.doc(id);
          return { ...document, async set(input) {
            if (failMember && id.endsWith(failMember)) throw new Error('Transient database failure');
            return document.set(input);
          } };
        },
      };
    },
  };
  const repository = createCloudBaseTaskRepository({ database });
  const participantIds = Array.from({ length: 200 }, (_, index) => `member-${index + 1}`);
  await assert.rejects(repository.saveTask(task({ participantIds })), /Transient database failure/);
  assert.equal(await repository.getTask('task-a'), undefined);
  assert.deepEqual(await repository.listTasksForMember('member-1'), []);
  failMember = '';
  await repository.saveTask(task({ participantIds }));
  assert.equal((await repository.getTask('task-a'))?.participantIds.length, 200);
  assert.deepEqual((await repository.listTasksForMember('member-200')).map((item) => item.id), ['task-a']);
});

test('persists submission versions across repository instances', async () => {
  const database = createMemoryCloudDatabase();
  const firstRepository = createCloudBaseTaskRepository({ database });
  const secondRepository = createCloudBaseTaskRepository({ database });
  await firstRepository.saveTask(task({ participantIds: ['member-1'] }));

  const first = await firstRepository.createSubmissionVersion({ taskId: 'task-a', memberProfileId: 'member-1', content: '初稿', fileIds: [], late: false, submittedAt: '2026-09-01T08:00:00Z', status: 'submitted' });
  const second = await secondRepository.createSubmissionVersion({ taskId: 'task-a', memberProfileId: 'member-1', content: '修改稿', fileIds: ['cloud://final.pdf'], late: false, submittedAt: '2026-09-01T08:10:00Z', status: 'submitted' });

  assert.deepEqual([first.version, second.version], [1, 2]);
  assert.deepEqual((await firstRepository.listSubmissionsForMember('member-1')).map((item) => item.id), [first.id, second.id]);
});

test('pages manager submissions and persists review updates only in the owning scope', async () => {
  const database = createMemoryCloudDatabase();
  const repository = createCloudBaseTaskRepository({ database });
  const participantIds = Array.from({ length: 105 }, (_, index) => `member-${index + 1}`);
  await repository.saveTask(task({ participantIds }));
  for (const memberProfileId of participantIds) {
    await repository.createSubmissionVersion({ taskId: 'task-a', memberProfileId, content: memberProfileId, fileIds: [], late: false, submittedAt: '2026-09-01T08:00:00Z', status: 'submitted' });
  }

  const submissions = await repository.listSubmissionsForManager({ organizationId: 'org-1', managerId: 'manager-a' });
  assert.equal(submissions.length, 105);
  assert.equal(await repository.updateSubmission({ organizationId: 'org-1', managerId: 'manager-b', submissionId: submissions[0].id, status: 'reviewed', score: 88, memberVisibleFeedback: '越权修改', reviewerUserId: 'manager-b', reviewedAt: '2026-09-01T08:30:00Z' }), undefined);

  const reviewed = await repository.updateSubmission({ organizationId: 'org-1', managerId: 'manager-a', submissionId: submissions[0].id, status: 'reviewed', score: 92, memberVisibleFeedback: '结构清晰', reviewerUserId: 'manager-a', reviewedAt: '2026-09-01T08:30:00Z' });
  assert.deepEqual({ status: reviewed?.status, score: reviewed?.score, reviewer: reviewed?.reviewerUserId }, { status: 'reviewed', score: 92, reviewer: 'manager-a' });
  assert.equal((await createCloudBaseTaskRepository({ database }).getSubmission(submissions[0].id))?.score, 92);
});

test('persists manager-scoped task updates and removes deleted participant assignments', async () => {
  const database = createMemoryCloudDatabase();
  const repository = createCloudBaseTaskRepository({ database });
  await repository.saveTask(task());
  await repository.saveTask(task({ id: 'task-b', managerId: 'manager-b', participantIds: ['member-3'] }));

  assert.deepEqual(
    (await repository.listTasksForManager({ organizationId: 'org-1', managerId: 'manager-a' })).map((item) => item.id),
    ['task-a'],
  );
  assert.equal(await repository.updateTask({
    organizationId: 'org-1', managerId: 'manager-b', taskId: 'task-a', changes: { name: '越权修改' },
  }), undefined);

  const updated = await repository.updateTask({
    organizationId: 'org-1', managerId: 'manager-a', taskId: 'task-a', changes: { name: '阅读反馈（修订）', participantIds: ['member-2'] },
  });
  assert.equal(updated?.name, '阅读反馈（修订）');
  assert.deepEqual(await repository.listTasksForMember('member-1'), []);
  assert.deepEqual((await repository.listTasksForMember('member-2')).map((item) => item.id), ['task-a']);

  assert.equal(await repository.deleteTask({ organizationId: 'org-1', managerId: 'manager-b', taskId: 'task-a' }), false);
  assert.equal(await repository.deleteTask({ organizationId: 'org-1', managerId: 'manager-a', taskId: 'task-a' }), true);
  assert.equal(await repository.getTask('task-a'), undefined);
  assert.deepEqual(await repository.listTasksForMember('member-2'), []);
});
