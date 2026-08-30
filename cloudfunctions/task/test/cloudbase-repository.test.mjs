import assert from 'node:assert/strict';
import test from 'node:test';

import { createCloudBaseTaskRepository } from '../src/cloudbase-repository.ts';

function clone(value) {
  return value === undefined ? undefined : structuredClone(value);
}

function createMemoryCloudDatabase() {
  const collections = new Map();
  const records = (name) => {
    if (!collections.has(name)) collections.set(name, new Map());
    return collections.get(name);
  };

  function query(name, filters = {}, offset = 0, pageSize = Infinity) {
    return {
      where(nextFilters) { return query(name, { ...filters, ...nextFilters }, offset, pageSize); },
      skip(nextOffset) { return query(name, filters, nextOffset, pageSize); },
      limit(nextPageSize) { return query(name, filters, offset, nextPageSize); },
      async get() {
        const data = [...records(name).values()]
          .filter((item) => Object.entries(filters).every(([key, value]) => item[key] === value))
          .slice(offset, offset + pageSize)
          .map(clone);
        return { data };
      },
    };
  }

  function collection(name) {
    return {
      where(filters) { return query(name, filters); },
      doc(id) {
        return {
          async set({ data }) { records(name).set(id, { ...clone(data), _id: id }); return { stats: { created: 1, updated: 0 } }; },
          async update({ data }) {
            const current = records(name).get(id);
            if (!current) return { stats: { updated: 0 } };
            records(name).set(id, { ...current, ...clone(data), _id: id });
            return { stats: { updated: 1 } };
          },
          async remove() { return { stats: { removed: records(name).delete(id) ? 1 : 0 } }; },
        };
      },
    };
  }

  const database = {
    collection,
    async runTransaction(callback) { return callback({ collection }); },
  };
  return database;
}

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
