export const TASK_STATUS = {
  PENDING: 'pending',
  SUBMITTED: 'submitted',
  LATE: 'late',
  RETURNED: 'returned',
  REVIEWED: 'reviewed',
  WAIVED: 'waived',
} as const;

export type TaskStatus = (typeof TASK_STATUS)[keyof typeof TASK_STATUS];

const allowedTransitions: Record<TaskStatus, readonly TaskStatus[]> = {
  [TASK_STATUS.PENDING]: [TASK_STATUS.SUBMITTED, TASK_STATUS.LATE, TASK_STATUS.WAIVED],
  [TASK_STATUS.SUBMITTED]: [TASK_STATUS.RETURNED, TASK_STATUS.REVIEWED],
  [TASK_STATUS.LATE]: [TASK_STATUS.RETURNED, TASK_STATUS.REVIEWED],
  [TASK_STATUS.RETURNED]: [TASK_STATUS.SUBMITTED, TASK_STATUS.LATE],
  [TASK_STATUS.REVIEWED]: [],
  [TASK_STATUS.WAIVED]: [],
};

export function canTransitionTask(from: TaskStatus, to: TaskStatus): boolean {
  return allowedTransitions[from].includes(to);
}
