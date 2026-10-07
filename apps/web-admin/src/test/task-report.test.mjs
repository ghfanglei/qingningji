import assert from 'node:assert/strict';
import test from 'node:test';
import { createTaskReport } from '../task-report.ts';

test('counts each assigned person once and groups their latest submission and final score', () => {
  const task = { id: 't', participantIds: ['a', 'b', 'c'], targetGroups: ['一班', '二班'] };
  const members = [
    { id: 'a', name: '甲', groups: ['一班'] },
    { id: 'b', name: '乙', groups: ['一班', '二班'] },
    { id: 'c', name: '丙', groups: ['二班'] },
  ];
  const submissions = [
    { id: 'old', taskId: 't', memberProfileId: 'a', version: 1, late: false, status: 'submitted' },
    { id: 'new', taskId: 't', memberProfileId: 'a', version: 2, late: true, status: 'reviewed', score: 72 },
    { id: 'b', taskId: 't', memberProfileId: 'b', version: 1, late: false, status: 'reviewed', score: 90 },
  ];
  const result = createTaskReport(task, members, submissions);
  assert.deepEqual(result.overall, { total: 3, missing: 1, onTime: 1, late: 1, reviewed: 2 });
  assert.equal(result.groups[0].people.find((person) => person.member.id === 'a').submission.id, 'new');
  assert.equal(result.groups[1].stats.missing, 1);
  assert.equal(result.groups[1].stats.onTime, 1);
});

test('keeps historical group membership after the current roster changes', () => {
  const result = createTaskReport({ id: 't', participantIds: ['a'], targetGroups: ['原班级'], groupParticipantIds: { 原班级: ['a'] } }, [{ id: 'a', name: '甲', groups: ['新班级'] }], []);
  assert.equal(result.groups[0].name, '原班级');
  assert.equal(result.groups[0].people[0].member.id, 'a');
});
