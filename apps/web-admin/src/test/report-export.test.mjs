import assert from 'node:assert/strict';
import test from 'node:test';
import { buildReportSheets } from '../report-export.ts';

test('combines selected historical task and sign-in snapshots without leaking other groups', () => {
  const session = { id: 's', name: '课堂签到', startsAt: '2026-10-07T08:00:00+08:00', onTimeUntil: '2026-10-07T08:30:00+08:00', closesAt: '2026-10-07T09:00:00+08:00', groupNames: ['一班', '二班'], participants: [] };
  const sheets = buildReportSheets({
    groups: ['一班'],
    members: [{ id: 'a', name: '甲', memberNo: '001', groups: ['新班级'] }, { id: 'b', name: '乙', memberNo: '002', groups: ['一班'] }, { id: 'c', name: '丙', memberNo: '003', groups: ['二班'] }],
    tasks: [{ id: 't', name: '资料提交', dueAt: '2026-10-07T10:00:00+08:00', participantIds: ['a', 'b', 'c'], targetGroups: ['一班', '二班'], groupParticipantIds: { 一班: ['a', 'b'], 二班: ['c'] } }],
    submissions: [{ id: 'old', taskId: 't', memberProfileId: 'a', version: 1, status: 'submitted', score: 50 }, { id: 'latest', taskId: 't', memberProfileId: 'a', version: 2, status: 'reviewed', late: true, score: 0 }, { id: 'other', taskId: 't', memberProfileId: 'c', version: 1, status: 'reviewed', score: 90 }],
    rosters: [{ session, people: [{ id: 'a', name: '甲', memberNo: '001', groups: ['一班'], record: { status: 'on_time', checkedAt: '2026-10-07T08:20:00+08:00' }, leave: null }, { id: 'b', name: '乙', memberNo: '002', groups: ['一班'], record: null, leave: { status: 'pending', submittedAt: '2026-10-07T08:10:00+08:00' } }, { id: 'c', name: '丙', memberNo: '003', groups: ['二班'], record: null, leave: null }] }],
    generatedAt: new Date('2026-10-07T01:00:00Z'),
  });
  const [summary, task, checkin] = sheets;
  assert.equal(summary.rows.length, 3);
  assert.deepEqual(summary.rows[1].slice(0, 10), ['一班', '甲', '001', 1, 1, 0, 1, 0, 1, 0]);
  assert.deepEqual(summary.rows[2].slice(10), [1, 0, 0, 0, 1, 0]);
  assert.equal(task.rows[1][4], '延期提交');
  assert.equal(task.rows[1][5], 2);
  assert.equal(checkin.rows.length, 3);
  assert.equal(checkin.rows[2][4], '请假待审核');
  assert.ok(!JSON.stringify(sheets).includes('丙'));
});

test('sums several selected tasks and sign-ins for the same member', () => {
  const member = { id: 'm', name: '成员', memberNo: '009', groups: ['教研组'] };
  const base = { startsAt: '2026-10-07T08:00:00+08:00', onTimeUntil: '2026-10-07T08:30:00+08:00', closesAt: '2026-10-07T09:00:00+08:00', groupNames: ['教研组'], participants: [] };
  const person = { ...member, record: null, leave: null };
  const sheets = buildReportSheets({
    groups: ['教研组'], members: [member],
    tasks: [{ id: 'a', name: '任务甲', dueAt: '', participantIds: ['m'], targetGroups: ['教研组'] }, { id: 'b', name: '任务乙', dueAt: '', participantIds: ['m'], targetGroups: ['教研组'] }],
    submissions: [{ id: 'a1', taskId: 'a', memberProfileId: 'm', version: 1, status: 'reviewed', score: 80 }],
    rosters: [{ session: { ...base, id: 's1', name: '签到甲' }, people: [{ ...person, record: { status: 'late', checkedAt: '2026-10-07T08:40:00+08:00' } }] }, { session: { ...base, id: 's2', name: '签到乙' }, people: [{ ...person, leave: { status: 'approved', submittedAt: '2026-10-07T08:10:00+08:00' } }] }],
  });
  assert.deepEqual(sheets[0].rows[1].slice(3), [2, 1, 1, 0, 1, 1, 80, 2, 0, 1, 1, 0, 0]);
  assert.equal(sheets[1].rows.length, 3);
  assert.equal(sheets[2].rows.length, 3);
});
