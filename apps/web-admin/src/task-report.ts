export type ReportTask = { id: string; participantIds: string[]; targetGroups?: string[]; groupParticipantIds?: Record<string, string[]> };
export type ReportMember = { id: string; name: string; memberNo?: string; groups: string[] };
export type ReportSubmission = { id: string; taskId: string; memberProfileId: string; version: number; late?: boolean; status: string; score?: number; rawScore?: number; scoreCoefficient?: number; submittedAt?: string; content?: string; link?: string; fileIds?: string[]; memberVisibleFeedback?: string };

type Person = { member: ReportMember; submission?: ReportSubmission };
type Stats = { total: number; missing: number; onTime: number; late: number; reviewed: number };

function stats(people: Person[]): Stats {
  return {
    total: people.length,
    missing: people.filter((person) => !person.submission).length,
    onTime: people.filter((person) => person.submission && !person.submission.late).length,
    late: people.filter((person) => person.submission?.late).length,
    reviewed: people.filter((person) => person.submission?.status === 'reviewed').length,
  };
}

export function createTaskReport(task: ReportTask, members: ReportMember[], submissions: ReportSubmission[]) {
  const byMember = new Map(members.map((member) => [member.id, member]));
  const latest = new Map<string, ReportSubmission>();
  submissions.filter((submission) => submission.taskId === task.id).forEach((submission) => {
    const current = latest.get(submission.memberProfileId);
    if (!current || submission.version > current.version || (submission.version === current.version && (submission.submittedAt ?? '') > (current.submittedAt ?? ''))) latest.set(submission.memberProfileId, submission);
  });
  const people = task.participantIds.map((id) => ({ member: byMember.get(id) ?? { id, name: '已移出名册人员', groups: [] }, submission: latest.get(id) }));
  const names = task.targetGroups?.length ? task.targetGroups : [...new Set(people.flatMap((person) => person.member.groups))];
  const groups = names.map((name) => {
    const snapshot = task.groupParticipantIds?.[name];
    const groupPeople = people.filter((person) => snapshot ? snapshot.includes(person.member.id) : person.member.groups.includes(name));
    return { name, people: groupPeople, stats: stats(groupPeople) };
  });
  const assigned = new Set(groups.flatMap((group) => group.people.map((person) => person.member.id)));
  const ungrouped = people.filter((person) => !assigned.has(person.member.id));
  if (ungrouped.length) groups.push({ name: names.length ? '其他参与人员' : '全部参与人员', people: ungrouped, stats: stats(ungrouped) });
  return { overall: stats(people), groups };
}
