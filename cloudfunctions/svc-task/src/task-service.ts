import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  PERMISSION_CODES,
  PermissionDeniedError,
  requirePermission,
  writeAuditLog,
  type Course,
  type CourseOrg,
  type OrgMember,
  type TaskCategory,
  type User,
} from '@qingning/shared';
import type { TaskDatabase } from './db';
import { loadTaskPermissionContext, requireActiveTaskUser } from './permission-context';

export const DEFAULT_MAX_ATTACHMENT_BYTES = 5 * 1024 * 1024; // 5MB

export const ALLOWED_ATTACHMENT_EXTENSIONS: ReadonlySet<string> = new Set([
  '.pdf',
  '.doc',
  '.docx',
  '.txt',
  '.md',
  '.zip',
  '.rar',
  '.png',
  '.jpg',
  '.jpeg',
  '.ts',
  '.tsx',
  '.js',
  '.jsx',
  '.py',
  '.java',
  '.c',
  '.cpp',
  '.h',
  '.html',
  '.css',
  '.json',
  '.sql',
]);

export interface TaskAttachment {
  fileId: string;
  fileName: string;
  sizeBytes: number;
  ext?: string;
}

export interface TaskDefinition {
  id: string;
  category: TaskCategory;
  title: string;
  description: string;
  courseId?: string;
  orgIds: string[];
  teacherId: string;
  guideFileIds: string[];
  rubric?: string;
  onTimeDeadline: number;
  allowLate: boolean;
  lateDeadline?: number;
  onTimeCoef: number;
  lateCoef: number;
  participantSnapshot: string[];
  status: 'active' | 'archived';
  createdAt: number;
  updatedAt: number;
}

export type TaskParticipantStatus = 'not_submitted' | 'submitted' | 'returned' | 'graded';

export interface TaskParticipant {
  id: string;
  taskId: string;
  userId: string;
  latestVersion: number;
  status: TaskParticipantStatus;
  preserveOnTimeOnResubmit?: boolean;
  isOnTime?: boolean;
  appliedCoef?: number;
  rawScore?: number;
  finalScore?: number;
  feedback?: string;
  returnReason?: string;
  gradedBy?: string;
  gradedAt?: number;
  aiSuggestedScore?: number;
  aiFeedback?: string;
  aiConfidenceFlag?: 'high' | 'needs_manual_review';
  updatedAt: number;
}

export interface TaskSubmission {
  id: string;
  taskId: string;
  userId: string;
  version: number;
  textContent?: string;
  linkUrl?: string;
  attachments: Array<TaskAttachment & { ext: string }>;
  idempotencyKey?: string;
  isOnTime: boolean;
  appliedCoef: number;
  submittedAt: number;
}

export interface CreateTaskInput {
  category: TaskCategory;
  title: string;
  description?: string;
  courseId?: string;
  orgIds?: string[];
  guideFileIds?: string[];
  rubric?: string;
  onTimeDeadline: number;
  allowLate?: boolean;
  lateDeadline?: number;
  onTimeCoef?: number;
  lateCoef?: number;
}

export interface SubmitTaskWorkInput {
  taskId: string;
  textContent?: string;
  linkUrl?: string;
  attachments?: TaskAttachment[];
  idempotencyKey?: string;
}

export interface ReturnTaskSubmissionInput {
  taskId: string;
  targetUserId: string;
  preserveOnTimeOnResubmit: boolean;
  reason: string;
}

export interface GradeTaskSubmissionInput {
  taskId: string;
  targetUserId: string;
  rawScore: number;
  feedback?: string;
  reason?: string;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

export function taskParticipantDocId(taskId: string, userId: string): string {
  return `${taskId}__${userId}`;
}

export function taskSubmissionDocId(taskId: string, userId: string, version: number): string {
  return `${taskId}__${userId}__v${version}`;
}

function getExtension(fileName: string): string {
  const idx = fileName.lastIndexOf('.');
  return idx >= 0 ? fileName.slice(idx).toLowerCase() : '';
}

function validateAttachments(attachments: TaskAttachment[]): Array<TaskAttachment & { ext: string }> {
  return attachments.map((att) => {
    const fileId = assertNonEmptyString(att.fileId, 'attachment.fileId');
    const fileName = assertNonEmptyString(att.fileName, 'attachment.fileName');
    const sizeBytes = Number(att.sizeBytes);
    if (!Number.isFinite(sizeBytes) || sizeBytes < 0 || sizeBytes > DEFAULT_MAX_ATTACHMENT_BYTES) {
      throw new Error(`Attachment ${fileName} exceeds max allowed size of 5MB`);
    }
    const ext = getExtension(fileName);
    if (!ALLOWED_ATTACHMENT_EXTENSIONS.has(ext)) {
      throw new Error(`Attachment extension "${ext || 'none'}" is not in whitelist`);
    }
    return { fileId, fileName, sizeBytes, ext };
  });
}

async function getTaskAndCourse(db: TaskDatabase, taskId: string) {
  const taskRes = await db.collection('tasks').doc(taskId).get();
  const task = taskRes.data as TaskDefinition | undefined;
  if (!task) {
    throw new Error(`Task ${taskId} not found`);
  }
  let course: Course | undefined;
  if (task.courseId) {
    const cRes = await db.collection('courses').doc(task.courseId).get();
    course = cRes.data as Course | undefined;
  }
  return { task, course };
}

/**
 * 发布实训（training）或作业（homework）任务，并在发布瞬间冻结参与学生快照。
 */
export async function createTask(
  db: TaskDatabase,
  actorId: string,
  input: CreateTaskInput,
  now: () => number = Date.now
): Promise<TaskDefinition> {
  if (input.category !== 'training' && input.category !== 'homework') {
    throw new Error('category must be training or homework');
  }
  const title = assertNonEmptyString(input.title, 'title');
  const onTimeDeadline = Number(input.onTimeDeadline);
  if (!Number.isFinite(onTimeDeadline) || onTimeDeadline <= 0) {
    throw new Error('onTimeDeadline must be a valid timestamp');
  }

  const allowLate = Boolean(input.allowLate);
  const lateDeadline = input.lateDeadline !== undefined ? Number(input.lateDeadline) : undefined;
  if (allowLate && lateDeadline !== undefined && lateDeadline < onTimeDeadline) {
    throw new Error('lateDeadline must be >= onTimeDeadline');
  }

  const onTimeCoef = input.onTimeCoef ?? 1.0;
  const lateCoef = input.lateCoef ?? 0.8;

  const ts = now();
  const courseId = input.courseId?.trim() || undefined;
  let targetOrgIds = [...new Set((input.orgIds ?? []).map((id) => id.trim()).filter(Boolean))];

  if (courseId) {
    const cRes = await db.collection('courses').doc(courseId).get();
    const course = cRes.data as Course | undefined;
    if (!course) {
      throw new Error(`Course ${courseId} not found`);
    }
    const ctx = await loadTaskPermissionContext(db, actorId, {
      courseTeacherId: course.teacherId,
      courseStatus: course.status,
      now: ts,
    });
    requirePermission(ctx, {
      permission: PERMISSION_CODES.TASK_CREATE,
      scopeType: 'course',
      scopeId: courseId,
      isWrite: true,
    });

    if (targetOrgIds.length === 0) {
      const bindingsRes = await db.collection('courseOrgs').where({ courseId }).limit(200).get();
      targetOrgIds = (bindingsRes.data as CourseOrg[]).map((b) => b.orgId);
    }
  } else {
    if (targetOrgIds.length === 0) {
      throw new Error('Either courseId or orgIds is required');
    }
    const ctx = await loadTaskPermissionContext(db, actorId, { now: ts });
    if (ctx.user?.baseRole === 'teacher' || ctx.user?.baseRole === 'system_admin') {
      requirePermission(ctx, {
        permission: PERMISSION_CODES.TASK_CREATE,
        scopeType: 'platform',
        scopeId: 'platform',
        isWrite: true,
      });
    } else {
      requirePermission(ctx, {
        permission: PERMISSION_CODES.TASK_CREATE,
        scopeType: 'organization',
        scopeId: targetOrgIds[0],
        isWrite: true,
      });
    }
  }

  if (targetOrgIds.length === 0) {
    throw new Error('No target organization found for task');
  }

  const [membersRes, usersRes] = await Promise.all([
    db.collection('orgMembers').where({}).limit(10000).get(),
    db.collection('users').where({ baseRole: 'student', status: 'active' }).limit(5000).get(),
  ]);

  const activeStudents = new Set((usersRes.data as User[]).map((u) => u.id));
  const orgSet = new Set(targetOrgIds);
  const participantSet = new Set<string>();
  for (const m of membersRes.data as OrgMember[]) {
    if (orgSet.has(m.orgId) && activeStudents.has(m.userId)) {
      participantSet.add(m.userId);
    }
  }
  const participantSnapshot = [...participantSet].sort();

  const id = newId('tsk');
  const task: TaskDefinition = {
    id,
    category: input.category,
    title,
    description: input.description?.trim() ?? '',
    ...(courseId ? { courseId } : {}),
    orgIds: targetOrgIds,
    teacherId: actorId,
    guideFileIds: (input.guideFileIds ?? []).map((f) => f.trim()).filter(Boolean),
    ...(input.rubric?.trim() ? { rubric: input.rubric.trim() } : {}),
    onTimeDeadline,
    allowLate,
    ...(lateDeadline !== undefined ? { lateDeadline } : {}),
    onTimeCoef,
    lateCoef,
    participantSnapshot,
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
  };

  await db.collection('tasks').doc(id).set({
    data: task as unknown as Record<string, unknown>,
  });

  // 初始化每个快照参与者的状态记录
  for (const uid of participantSnapshot) {
    const pId = taskParticipantDocId(id, uid);
    const participant: TaskParticipant = {
      id: pId,
      taskId: id,
      userId: uid,
      latestVersion: 0,
      status: 'not_submitted',
      updatedAt: ts,
    };
    await db.collection('taskParticipants').doc(pId).set({
      data: participant as unknown as Record<string, unknown>,
    });
  }

  await writeAuditLog(db, {
    actorId,
    action: 'task.create',
    scopeType: courseId ? 'course' : 'organization',
    scopeId: courseId ?? targetOrgIds[0],
    targetId: id,
    after: task,
    createdAt: ts,
  });

  return task;
}

/**
 * 学生个人多版本提交：
 * - 校验文件大小（≤5MB）与白名单后缀
 * - 校验 idempotencyKey 防重复提交
 * - 退回重交时依据 preserveOnTimeOnResubmit 判定准时/延期系数
 * - 事务递增 taskParticipants.latestVersion 并写入不可覆盖的 taskSubmissions 版本记录
 */
export async function submitTaskWork(
  db: TaskDatabase,
  actorId: string,
  input: SubmitTaskWorkInput,
  now: () => number = Date.now
): Promise<{ deduplicated: boolean; participant: TaskParticipant; submission: TaskSubmission }> {
  await requireActiveTaskUser(db, actorId);
  const taskId = assertNonEmptyString(input.taskId, 'taskId');
  const { task, course } = await getTaskAndCourse(db, taskId);

  if (course?.status === 'archived' || task.status === 'archived') {
    throw new PermissionDeniedError('Task or course is archived', 403, 'COURSE_ARCHIVED');
  }
  if (!task.participantSnapshot.includes(actorId)) {
    throw new PermissionDeniedError(
      'User is not in task participantSnapshot',
      403,
      'NOT_IN_PARTICIPANT_SNAPSHOT'
    );
  }

  const textContent = input.textContent?.trim() || undefined;
  const linkUrl = input.linkUrl?.trim() || undefined;
  const attachments = validateAttachments(input.attachments ?? []);
  if (!textContent && !linkUrl && attachments.length === 0) {
    throw new Error('Submission requires textContent, linkUrl, or at least one attachment');
  }

  const idempotencyKey = input.idempotencyKey?.trim() || undefined;
  const ts = now();

  return db.runTransaction(async (tx) => {
    if (idempotencyKey) {
      const existingByKey = await tx
        .collection('taskSubmissions')
        .where({ taskId, userId: actorId, idempotencyKey })
        .limit(1)
        .get();
      if (existingByKey.data.length > 0) {
        const sub = existingByKey.data[0] as TaskSubmission;
        const pRes = await tx
          .collection('taskParticipants')
          .doc(taskParticipantDocId(taskId, actorId))
          .get();
        return {
          deduplicated: true,
          participant: pRes.data as TaskParticipant,
          submission: sub,
        };
      }
    }

    const pId = taskParticipantDocId(taskId, actorId);
    const pRef = tx.collection('taskParticipants').doc(pId);
    const prevP = ((await pRef.get()).data as TaskParticipant | undefined) ?? {
      id: pId,
      taskId,
      userId: actorId,
      latestVersion: 0,
      status: 'not_submitted' as const,
      updatedAt: ts,
    };

    let isOnTime: boolean;
    if (prevP.status === 'returned' && prevP.preserveOnTimeOnResubmit === true) {
      isOnTime = true;
    } else {
      isOnTime = ts <= task.onTimeDeadline;
    }

    if (!isOnTime) {
      if (!task.allowLate) {
        throw new PermissionDeniedError('Late submission is not allowed', 403, 'LATE_DISABLED');
      }
      if (task.lateDeadline !== undefined && ts > task.lateDeadline) {
        throw new PermissionDeniedError('Submission deadline has passed', 403, 'DEADLINE_PASSED');
      }
    }

    const appliedCoef = isOnTime ? task.onTimeCoef : task.lateCoef;
    const nextVersion = prevP.latestVersion + 1;
    const subId = taskSubmissionDocId(taskId, actorId, nextVersion);

    const submission: TaskSubmission = {
      id: subId,
      taskId,
      userId: actorId,
      version: nextVersion,
      ...(textContent ? { textContent } : {}),
      ...(linkUrl ? { linkUrl } : {}),
      attachments,
      ...(idempotencyKey ? { idempotencyKey } : {}),
      isOnTime,
      appliedCoef,
      submittedAt: ts,
    };

    await tx.collection('taskSubmissions').doc(subId).set({
      data: submission as unknown as Record<string, unknown>,
    });

    const updatedParticipant: TaskParticipant = {
      ...prevP,
      latestVersion: nextVersion,
      status: 'submitted',
      isOnTime,
      appliedCoef,
      updatedAt: ts,
    };
    await pRef.set({
      data: updatedParticipant as unknown as Record<string, unknown>,
    });

    return {
      deduplicated: false,
      participant: updatedParticipant,
      submission,
    };
  });
}

/**
 * 教师退回修改（必选 preserveOnTimeOnResubmit，强制防自审并写审计日志）。
 */
export async function returnTaskSubmission(
  db: TaskDatabase,
  actorId: string,
  input: ReturnTaskSubmissionInput,
  now: () => number = Date.now
): Promise<TaskParticipant> {
  const taskId = assertNonEmptyString(input.taskId, 'taskId');
  const targetUserId = assertNonEmptyString(input.targetUserId, 'targetUserId');
  const reason = assertNonEmptyString(input.reason, 'reason');
  if (typeof input.preserveOnTimeOnResubmit !== 'boolean') {
    throw new Error('preserveOnTimeOnResubmit boolean is required when returning a submission');
  }

  const { task, course } = await getTaskAndCourse(db, taskId);
  const ts = now();
  const ctx = await loadTaskPermissionContext(db, actorId, {
    courseTeacherId: course?.teacherId ?? task.teacherId,
    courseStatus: course?.status,
    now: ts,
  });

  const scopeType = task.courseId ? 'course' : 'organization';
  const scopeId = task.courseId ?? task.orgIds[0];

  requirePermission(ctx, {
    permission: PERMISSION_CODES.TASK_RETURN,
    scopeType,
    scopeId,
    targetUserId,
    isWrite: true,
  });

  const pId = taskParticipantDocId(taskId, targetUserId);
  const pRef = db.collection('taskParticipants').doc(pId);
  const existing = (await pRef.get()).data as TaskParticipant | undefined;
  if (!existing || existing.latestVersion === 0) {
    throw new Error(`No submission found for user ${targetUserId} on task ${taskId}`);
  }

  const updated: TaskParticipant = {
    ...existing,
    status: 'returned',
    preserveOnTimeOnResubmit: input.preserveOnTimeOnResubmit,
    returnReason: reason,
    updatedAt: ts,
  };

  await pRef.set({ data: updated as unknown as Record<string, unknown> });

  await writeAuditLog(db, {
    actorId,
    action: 'task.submission.return',
    scopeType,
    scopeId,
    targetId: targetUserId,
    before: existing,
    after: updated,
    reason,
    createdAt: ts,
  });

  return updated;
}

/**
 * 人工评分：自动计算 finalScore = rawScore * appliedCoef，未归档课程可改分并记审计日志。
 */
export async function gradeTaskSubmission(
  db: TaskDatabase,
  actorId: string,
  input: GradeTaskSubmissionInput,
  now: () => number = Date.now
): Promise<TaskParticipant> {
  const taskId = assertNonEmptyString(input.taskId, 'taskId');
  const targetUserId = assertNonEmptyString(input.targetUserId, 'targetUserId');
  const rawScore = Number(input.rawScore);
  if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > 100) {
    throw new Error('rawScore must be a number between 0 and 100');
  }

  const { task, course } = await getTaskAndCourse(db, taskId);
  const ts = now();
  const ctx = await loadTaskPermissionContext(db, actorId, {
    courseTeacherId: course?.teacherId ?? task.teacherId,
    courseStatus: course?.status,
    now: ts,
  });

  const scopeType = task.courseId ? 'course' : 'organization';
  const scopeId = task.courseId ?? task.orgIds[0];

  requirePermission(ctx, {
    permission: PERMISSION_CODES.TASK_GRADE,
    scopeType,
    scopeId,
    targetUserId,
    isWrite: true,
  });

  const pId = taskParticipantDocId(taskId, targetUserId);
  const pRef = db.collection('taskParticipants').doc(pId);
  const existing = (await pRef.get()).data as TaskParticipant | undefined;
  if (!existing || existing.latestVersion === 0) {
    throw new Error(`No submission found for user ${targetUserId} on task ${taskId}`);
  }

  const appliedCoef = existing.appliedCoef ?? task.onTimeCoef;
  const finalScore = Math.round(rawScore * appliedCoef * 100) / 100;

  const updated: TaskParticipant = {
    ...existing,
    status: 'graded',
    rawScore,
    appliedCoef,
    finalScore,
    ...(input.feedback?.trim() ? { feedback: input.feedback.trim() } : {}),
    gradedBy: actorId,
    gradedAt: ts,
    updatedAt: ts,
  };

  await pRef.set({ data: updated as unknown as Record<string, unknown> });

  await writeAuditLog(db, {
    actorId,
    action: 'task.submission.grade',
    scopeType,
    scopeId,
    targetId: targetUserId,
    before: existing,
    after: updated,
    reason: input.reason?.trim() || undefined,
    createdAt: ts,
  });

  return updated;
}

/**
 * 列出任务（支持按 category: 'training' | 'homework' 严格分栏）。
 */
export async function listTasks(
  db: TaskDatabase,
  actorId: string,
  filter: { category?: TaskCategory; courseId?: string } = {}
): Promise<TaskDefinition[]> {
  await requireActiveTaskUser(db, actorId);
  const query: Record<string, unknown> = {};
  if (filter.category) query.category = filter.category;
  if (filter.courseId) query.courseId = filter.courseId;
  const res = await db.collection('tasks').where(query).limit(500).get();
  return (res.data as TaskDefinition[]).sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * 获取任务参与列表及各版本提交记录（支持按状态筛选）。
 */
export async function getTaskGradingDetail(
  db: TaskDatabase,
  actorId: string,
  taskId: string
): Promise<{
  task: TaskDefinition;
  participants: TaskParticipant[];
  submissions: TaskSubmission[];
}> {
  await requireActiveTaskUser(db, actorId);
  const id = assertNonEmptyString(taskId, 'taskId');
  const { task } = await getTaskAndCourse(db, id);

  const [pRes, sRes] = await Promise.all([
    db.collection('taskParticipants').where({ taskId: id }).limit(1000).get(),
    db.collection('taskSubmissions').where({ taskId: id }).limit(5000).get(),
  ]);

  return {
    task,
    participants: (pRes.data as TaskParticipant[]).sort((a, b) => a.userId.localeCompare(b.userId)),
    submissions: (sRes.data as TaskSubmission[]).sort((a, b) => b.version - a.version),
  };
}

/**
 * 学生端：获取本人参与的实训与作业任务及个人提交状态。
 */
export async function listMyTasks(
  db: TaskDatabase,
  actorId: string,
  category?: TaskCategory
): Promise<Array<TaskDefinition & { myParticipant: TaskParticipant | null }>> {
  await requireActiveTaskUser(db, actorId);
  const query: Record<string, unknown> = {};
  if (category) query.category = category;

  const [tasksRes, partsRes] = await Promise.all([
    db.collection('tasks').where(query).limit(500).get(),
    db.collection('taskParticipants').where({ userId: actorId }).limit(500).get(),
  ]);

  const partMap = new Map<string, TaskParticipant>();
  for (const p of partsRes.data as TaskParticipant[]) {
    partMap.set(p.taskId, p);
  }

  return (tasksRes.data as TaskDefinition[])
    .filter((t) => t.participantSnapshot.includes(actorId))
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((t) => ({
      ...t,
      myParticipant: partMap.get(t.id) ?? null,
    }));
}

export interface CourseLearningStatus {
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

/**
 * 学生学习状态看板：按课程维度聚合本人出勤率（准时/迟到/请假/缺勤）、
 * 实训完成率与均分、作业完成率与均分，以及待交/被退回提醒。
 */
export async function getStudentLearningDashboard(
  db: TaskDatabase,
  actorId: string
): Promise<{
  courses: CourseLearningStatus[];
  reminders: Array<{ taskId: string; title: string; category: TaskCategory; reason: 'pending' | 'returned' }>;
}> {
  const user = await requireActiveTaskUser(db, actorId);
  if (user.baseRole === 'student' && !user.studentNo) {
    return { courses: [], reminders: [] };
  }

  const [membersRes, bindingsRes, coursesRes, sessionsRes, recordsRes, leavesRes, tasksRes, partsRes] =
    await Promise.all([
      db.collection('orgMembers').where({ userId: actorId }).limit(200).get(),
      db.collection('courseOrgs').where({}).limit(1000).get(),
      db.collection('courses').where({}).limit(500).get(),
      db.collection('checkinSessions').where({}).limit(500).get(),
      db.collection('checkinRecords').where({ userId: actorId }).limit(1000).get(),
      db.collection('leaveRequests').where({ userId: actorId }).limit(1000).get(),
      db.collection('tasks').where({}).limit(500).get(),
      db.collection('taskParticipants').where({ userId: actorId }).limit(1000).get(),
    ]);

  const myOrgIds = new Set((membersRes.data as OrgMember[]).map((m) => m.orgId));
  const myCourseIds = new Set<string>();
  for (const b of bindingsRes.data as CourseOrg[]) {
    if (myOrgIds.has(b.orgId)) myCourseIds.add(b.courseId);
  }

  const myCourses = (coursesRes.data as Course[]).filter((c) => myCourseIds.has(c.id));
  const recordBySession = new Map<string, { status: string }>();
  for (const r of recordsRes.data as Array<{ sessionId: string; status: string }>) {
    recordBySession.set(r.sessionId, r);
  }
  const approvedLeaveSessions = new Set<string>();
  for (const l of leavesRes.data as Array<{ sessionId: string; status: string }>) {
    if (l.status === 'approved') approvedLeaveSessions.add(l.sessionId);
  }
  const partByTask = new Map<string, TaskParticipant>();
  for (const p of partsRes.data as TaskParticipant[]) {
    partByTask.set(p.taskId, p);
  }

  const sessions = sessionsRes.data as Array<{
    id: string;
    courseId?: string;
    participantSnapshot: string[];
  }>;
  const tasks = tasksRes.data as TaskDefinition[];
  const reminders: Array<{
    taskId: string;
    title: string;
    category: TaskCategory;
    reason: 'pending' | 'returned';
  }> = [];

  const dashboardCourses: CourseLearningStatus[] = myCourses.map((course) => {
    const courseSessions = sessions.filter(
      (s) => s.courseId === course.id && s.participantSnapshot.includes(actorId)
    );
    let onTime = 0;
    let late = 0;
    let leave = 0;
    let absent = 0;
    for (const s of courseSessions) {
      const rec = recordBySession.get(s.id);
      if (rec?.status === 'on_time') onTime += 1;
      else if (rec?.status === 'late') late += 1;
      else if (approvedLeaveSessions.has(s.id)) leave += 1;
      else absent += 1;
    }
    const attTotal = courseSessions.length;
    const ratePercent = attTotal > 0 ? Math.round(((onTime + late) / attTotal) * 100) : 100;

    const calcTaskMetrics = (category: TaskCategory) => {
      const catTasks = tasks.filter(
        (t) =>
          t.courseId === course.id &&
          t.category === category &&
          t.participantSnapshot.includes(actorId)
      );
      let completed = 0;
      let returned = 0;
      let pending = 0;
      const scores: number[] = [];

      for (const t of catTasks) {
        const p = partByTask.get(t.id);
        if (!p || p.status === 'not_submitted') {
          pending += 1;
          reminders.push({ taskId: t.id, title: t.title, category, reason: 'pending' });
        } else if (p.status === 'returned') {
          returned += 1;
          reminders.push({ taskId: t.id, title: t.title, category, reason: 'returned' });
        } else {
          completed += 1;
          if (typeof p.finalScore === 'number') scores.push(p.finalScore);
        }
      }
      const total = catTasks.length;
      const completionRatePercent = total > 0 ? Math.round((completed / total) * 100) : 100;
      const avgScore =
        scores.length > 0
          ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
          : null;
      return { total, completed, returned, pending, completionRatePercent, avgScore };
    };

    return {
      courseId: course.id,
      courseName: course.name,
      semester: course.semester,
      attendance: { total: attTotal, onTime, late, leave, absent, ratePercent },
      training: calcTaskMetrics('training'),
      homework: calcTaskMetrics('homework'),
    };
  });

  return { courses: dashboardCourses, reminders };
}
