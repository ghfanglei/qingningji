import { callCommand } from '../services/cloud';

export interface MpTaskParticipant {
  latestVersion: number;
  status: 'not_submitted' | 'submitted' | 'returned' | 'graded';
  finalScore?: number;
  returnReason?: string;
  feedback?: string;
}

export interface MpTaskItem {
  id: string;
  category: 'training' | 'homework';
  title: string;
  description: string;
  onTimeDeadline: number;
  allowLate: boolean;
  myParticipant: MpTaskParticipant | null;
}

export interface MpCourseLearningStatus {
  courseId: string;
  courseName: string;
  semester: string;
  attendance: {
    total: number;
    onTime: number;
    late: number;
    leave: number;
    absent: number;
    ratePercent: number;
  };
  training: {
    total: number;
    completed: number;
    returned: number;
    pending: number;
    completionRatePercent: number;
    avgScore: number | null;
  };
  homework: {
    total: number;
    completed: number;
    returned: number;
    pending: number;
    completionRatePercent: number;
    avgScore: number | null;
  };
}

export interface MpLearningDashboard {
  courses: MpCourseLearningStatus[];
  reminders: Array<{
    taskId: string;
    title: string;
    category: 'training' | 'homework';
    reason: 'pending' | 'returned';
  }>;
}

async function callSvcTask<T>(
  action: string,
  payload: Record<string, unknown> = {},
  userId?: string
): Promise<T> {
  const res = await callCommand('svc-task', {
    action,
    payload,
    ...(userId ? { userId } : {}),
  });
  const result = res.result as { ok?: boolean; data?: T; message?: string } | undefined;
  if (!result || result.ok === false) {
    throw new Error(result?.message ?? `调用 ${action} 失败`);
  }
  return result.data as T;
}

export function listMyTasks(userId: string, category?: 'training' | 'homework'): Promise<MpTaskItem[]> {
  return callSvcTask<MpTaskItem[]>('task.mine', category ? { category } : {}, userId);
}

export function submitTaskWork(
  userId: string,
  input: {
    taskId: string;
    textContent?: string;
    linkUrl?: string;
    attachments?: Array<{ fileId: string; fileName: string; sizeBytes: number }>;
    idempotencyKey?: string;
  }
): Promise<unknown> {
  return callSvcTask('task.submit', input, userId);
}

export function registerPrivateFile(
  userId: string,
  input: { fileId: string; fileName: string; sizeBytes: number; scopeType: string; scopeId: string }
): Promise<unknown> {
  return callSvcTask('task.file.register', input, userId);
}

export function getStudentLearningDashboard(userId: string): Promise<MpLearningDashboard> {
  return callSvcTask<MpLearningDashboard>('task.studentDashboard', {}, userId);
}
