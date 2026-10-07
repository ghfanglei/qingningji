import type { ReportSubmission } from './task-report.js';

export type TaskStatusFilter = 'all' | 'submitted' | 'missing' | 'late' | 'awaiting_review' | 'reviewed' | 'returned';

export function matchesTaskStatus(submission: ReportSubmission | undefined, filter: TaskStatusFilter) {
  if (filter === 'all') return true;
  if (filter === 'missing') return !submission;
  if (!submission) return false;
  if (filter === 'submitted') return true;
  if (filter === 'late') return submission.late === true;
  if (filter === 'awaiting_review') return submission.status === 'submitted' || submission.status === 'late';
  return submission.status === filter;
}
