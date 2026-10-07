export type MemberTaskDeadline = { status: string; dueAt?: string; lateDueAt?: string; allowLate?: boolean };

export function deadlineState(task: MemberTaskDeadline, now = Date.now()): 'on_time' | 'late' | 'closed' {
  const due = Date.parse(task.dueAt ?? '');
  if (!Number.isFinite(due) || now <= due) return 'on_time';
  const lateDue = Date.parse(task.lateDueAt ?? '');
  return task.allowLate && Number.isFinite(lateDue) && now <= lateDue ? 'late' : 'closed';
}

export function memberTaskStatus(task: MemberTaskDeadline, now = Date.now()): string {
  if (task.status !== 'not_submitted' && task.status !== 'returned') {
    return { submitted: '待评分', late: '延期提交 · 待评分', reviewed: '已评分' }[task.status] ?? task.status;
  }
  const deadline = deadlineState(task, now);
  if (deadline === 'closed') return task.status === 'returned' ? '需修改 · 已截止' : '已截止';
  if (deadline === 'late') return task.status === 'returned' ? '需修改 · 延期提交中' : '延期提交中';
  return task.status === 'returned' ? '需修改' : '待提交';
}

export function chinaTime(value?: string): string {
  if (!value || !Number.isFinite(Date.parse(value))) return '未设置';
  return new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
}
