import { createTaskReport, type ReportMember, type ReportSubmission, type ReportTask } from './task-report.ts';

export type ExportTask = ReportTask & { name: string; dueAt: string; createdAt?: string };
export type ExportSession = { id: string; name: string; createdAt?: string; startsAt: string; onTimeUntil: string; closesAt: string; groupNames: string[]; participants: Array<{ id: string; name: string; memberNo: string; groups: string[] }> };
export type ExportRoster = { session: ExportSession; people: Array<{ id: string; name: string; memberNo: string; groups: string[]; record: { status: 'on_time' | 'late'; checkedAt: string } | null; leave: { status: 'pending' | 'approved' | 'rejected' | 'withdrawn'; submittedAt: string } | null }> };
export type Cell = string | number;
export type Sheet = { name: string; rows: Cell[][] };

const dateText = (value?: string) => value && Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '';
const latestSubmission = (items: ReportSubmission[], taskId: string, memberId: string) => items.filter((item) => item.taskId === taskId && item.memberProfileId === memberId).sort((a, b) => b.version - a.version || (b.submittedAt ?? '').localeCompare(a.submittedAt ?? ''))[0];
const checkinStatus = (person: ExportRoster['people'][number]) => person.record?.status === 'on_time' ? '准时签到' : person.record?.status === 'late' ? '迟到签到' : person.leave?.status === 'approved' ? '已批准请假' : person.leave?.status === 'pending' ? '请假待审核' : '未签到';

export function buildReportSheets(input: { groups: string[]; members: ReportMember[]; tasks: ExportTask[]; submissions: ReportSubmission[]; rosters: ExportRoster[]; generatedAt?: Date }): Sheet[] {
  const { groups, members, tasks, submissions, rosters } = input;
  const summary: Cell[][] = [['群组', '姓名', '学号或工号', '文档任务数', '已提交', '准时提交', '延期提交', '未提交', '已评分', '平均最终分', '签到任务数', '准时签到', '迟到签到', '已批准请假', '请假待审核', '未签到']];
  const taskRows: Cell[][] = [['群组', '任务', '姓名', '学号或工号', '提交状态', '提交次数', '提交时间', '原始分', '评分系数', '最终分']];
  const checkinRows: Cell[][] = [['群组', '签到任务', '姓名', '学号或工号', '签到状态', '签到时间', '请假申请时间', '开始时间', '准时截止', '最终截止']];
  const byId = new Map(members.map((member) => [member.id, member]));
  const taskReports = tasks.map((task) => ({ task, report: createTaskReport(task, members, submissions) }));
  const groupSet = new Set(groups);
  const rows = new Map<string, { group: string; id: string; name: string; memberNo: string; task: Record<string, number>; checkin: Record<string, number>; scores: number[] }>();
  const personRow = (group: string, id: string, name: string, memberNo: string) => {
    const key = `${group}\u0000${id}`;
    let row = rows.get(key);
    if (!row) {
      row = { group, id, name, memberNo, task: {}, checkin: {}, scores: [] };
      rows.set(key, row);
    } else {
      if (!row.name || row.name === '已移出名册人员') row.name = name;
      if (!row.memberNo) row.memberNo = memberNo;
    }
    return row;
  };
  for (const member of members) for (const group of member.groups) if (groupSet.has(group)) personRow(group, member.id, member.name, member.memberNo ?? '');
  for (const { task, report } of taskReports) for (const group of report.groups) {
    if (!groupSet.has(group.name)) continue;
    for (const { member, submission: reportSubmission } of group.people) {
      const known = byId.get(member.id);
      const row = personRow(group.name, member.id, known?.name ?? member.name, known?.memberNo ?? member.memberNo ?? '');
      const submission = reportSubmission ?? latestSubmission(submissions, task.id, member.id);
      row.task.total = (row.task.total ?? 0) + 1;
      const status = !submission ? '未提交' : submission.status === 'returned' ? '已退回' : submission.late ? '延期提交' : '准时提交';
      if (!submission || submission.status === 'returned') row.task.missing = (row.task.missing ?? 0) + 1;
      else {
        row.task.submitted = (row.task.submitted ?? 0) + 1;
        const key = submission.late ? 'late' : 'onTime'; row.task[key] = (row.task[key] ?? 0) + 1;
      }
      if (submission?.status === 'reviewed') row.task.reviewed = (row.task.reviewed ?? 0) + 1;
      if (typeof submission?.score === 'number') row.scores.push(submission.score);
      taskRows.push([group.name, task.name, row.name, row.memberNo, status, submission?.version ?? 0, dateText(submission?.submittedAt), submission?.rawScore ?? '', submission?.scoreCoefficient ?? '', submission?.score ?? '']);
    }
  }
  for (const roster of rosters) for (const person of roster.people) {
    for (const group of person.groups.filter((name) => groupSet.has(name) && roster.session.groupNames.includes(name))) {
      const row = personRow(group, person.id, person.name, person.memberNo);
      const status = checkinStatus(person);
      row.checkin.total = (row.checkin.total ?? 0) + 1;
      const key = ({ '准时签到': 'onTime', '迟到签到': 'late', '已批准请假': 'approvedLeave', '请假待审核': 'pendingLeave', '未签到': 'missing' } as Record<string, string>)[status];
      row.checkin[key] = (row.checkin[key] ?? 0) + 1;
      checkinRows.push([group, roster.session.name, row.name, row.memberNo, status, dateText(person.record?.checkedAt), dateText(person.leave?.submittedAt), dateText(roster.session.startsAt), dateText(roster.session.onTimeUntil), dateText(roster.session.closesAt)]);
    }
  }
  for (const row of [...rows.values()].sort((a, b) => a.group.localeCompare(b.group, 'zh-CN') || a.memberNo.localeCompare(b.memberNo, 'zh-CN') || a.name.localeCompare(b.name, 'zh-CN'))) {
    const task = row.task, checkin = row.checkin;
    summary.push([row.group, row.name, row.memberNo, task.total ?? 0, task.submitted ?? 0, task.onTime ?? 0, task.late ?? 0, task.missing ?? 0, task.reviewed ?? 0, row.scores.length ? Math.round(row.scores.reduce((a, b) => a + b, 0) / row.scores.length * 100) / 100 : '', checkin.total ?? 0, checkin.onTime ?? 0, checkin.late ?? 0, checkin.approvedLeave ?? 0, checkin.pendingLeave ?? 0, checkin.missing ?? 0]);
  }
  const info: Cell[][] = [['项目', '内容'], ['导出时间', dateText((input.generatedAt ?? new Date()).toISOString())], ['群组', groups.join('、')], ['文档任务', tasks.map((task) => task.name).join('、') || '未选择'], ['签到任务', rosters.map((roster) => roster.session.name).join('、') || '未选择'], ['统计口径', '每个群组每人一行；任务与签到按发布时的参与名单统计；重复认领群组分别列示。'], ['未提交', '没有有效提交或最新提交已退回。'], ['未签到', '既未签到，也没有待审核或已批准请假。'], ['平均最终分', '仅统计已有最终分的任务。']];
  return [{ name: '逐人汇总', rows: summary }, { name: '任务明细', rows: taskRows }, { name: '签到明细', rows: checkinRows }, { name: '导出说明', rows: info }];
}
