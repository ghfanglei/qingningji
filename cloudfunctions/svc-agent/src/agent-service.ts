import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  PermissionDeniedError,
  writeAuditLog,
  type Course,
  type User,
} from '@qingning/shared';
import { getChannelAdapter, type AgentChannelType } from './channel-adapter';
import type { AgentDatabase } from './db';
import type { ChatToolDefinition, LlmClient } from './llm-client';

export interface TeacherAgentPrefs {
  teacherId: string;
  defaultCourseId?: string;
  defaultOrgIds?: string[];
  defaultDeviceId?: string;
  defaultLocation?: string;
  defaultOnTimeGraceMinutes: number;
  defaultDurationMinutes: number;
  updatedAt: number;
}

export interface AgentActionDraft {
  id: string;
  teacherId: string;
  actionType: 'checkin.session.create';
  payload: {
    title: string;
    location: string;
    courseId?: string;
    orgIds?: string[];
    deviceId: string;
    onTimeGraceMinutes: number;
    durationMinutes: number;
  };
  status: 'pending' | 'confirmed' | 'expired';
  expiresAt: number;
  createdAt: number;
  confirmedAt?: number;
}

export type CheckinCreateInvoker = (input: {
  teacherId: string;
  title: string;
  location: string;
  courseId?: string;
  orgIds?: string[];
  deviceId: string;
  startAt: number;
  onTimeDeadline: number;
  endAt: number;
}) => Promise<Record<string, unknown>>;

const DRAFT_TTL_MS = 10 * 60_000;

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/**
 * 严格权限隔离：仅 baseRole === 'teacher' 且状态正常的用户可调用智能体，
 * 班干部、学生与非教师角色一律返回 403。
 */
export async function requireTeacherOnly(db: AgentDatabase, actorId: string): Promise<User> {
  if (!actorId) {
    throw new PermissionDeniedError('Authenticated teacher is required', 401, 'UNAUTHENTICATED');
  }
  const res = await db.collection('users').doc(actorId).get();
  const user = res.data as User | undefined;
  if (!user) {
    throw new PermissionDeniedError('Authenticated teacher is required', 401, 'UNAUTHENTICATED');
  }
  if (user.status !== 'active') {
    throw new PermissionDeniedError('User account is disabled', 403, 'USER_DISABLED');
  }
  if (user.baseRole !== 'teacher') {
    throw new PermissionDeniedError(
      'Teacher assistant is restricted to baseRole === "teacher" only',
      403,
      'TEACHER_ONLY_FORBIDDEN'
    );
  }
  return user;
}

/**
 * 只读 Tool 1：get_teacher_daily_brief（今日待办简报）
 */
export async function getTeacherDailyBrief(db: AgentDatabase, teacherId: string) {
  await requireTeacherOnly(db, teacherId);

  const [coursesRes, sessionsRes, leavesRes, tasksRes, partsRes] = await Promise.all([
    db.collection('courses').where({ teacherId }).limit(200).get(),
    db.collection('checkinSessions').where({ teacherId }).limit(200).get(),
    db.collection('leaveRequests').where({ status: 'pending' }).limit(500).get(),
    db.collection('tasks').where({ teacherId }).limit(200).get(),
    db.collection('taskParticipants').where({}).limit(5000).get(),
  ]);

  const mySessions = sessionsRes.data as Array<{ id: string; title: string; status: string }>;
  const mySessionIds = new Set(mySessions.map((s) => s.id));
  const pendingLeaves = (leavesRes.data as Array<{ id: string; sessionId: string }>).filter((l) =>
    mySessionIds.has(l.sessionId)
  );

  const myTasks = tasksRes.data as Array<{
    id: string;
    title: string;
    category: string;
    onTimeDeadline: number;
    participantSnapshot: string[];
  }>;
  const partsByTask = new Map<string, Array<{ status: string }>>();
  for (const p of partsRes.data as Array<{ taskId: string; status: string }>) {
    const list = partsByTask.get(p.taskId) ?? [];
    list.push(p);
    partsByTask.set(p.taskId, list);
  }

  let readyToGradeCount = 0;
  let pendingSubmitTaskCount = 0;
  for (const task of myTasks) {
    const parts = partsByTask.get(task.id) ?? [];
    const submittedCount = parts.filter((p) => p.status === 'submitted').length;
    const unsubmittedCount = parts.filter(
      (p) => p.status === 'not_submitted' || p.status === 'returned'
    ).length;
    if (submittedCount > 0 && unsubmittedCount === 0) readyToGradeCount += 1;
    if (unsubmittedCount > 0) pendingSubmitTaskCount += 1;
  }

  const activeCourses = (coursesRes.data as Course[]).filter((c) => c.status === 'active');
  const qqNoticeText = [
    `【青柠助教 · 今日教学简报】`,
    `• 授课中课程：${activeCourses.length} 门`,
    `• 待审批请假：${pendingLeaves.length} 条`,
    `• 存在未交/退回的任务：${pendingSubmitTaskCount} 项`,
    `• 已收齐待批改任务：${readyToGradeCount} 项`,
  ].join('\n');

  return {
    activeCourseCount: activeCourses.length,
    pendingLeaveCount: pendingLeaves.length,
    pendingSubmitTaskCount,
    readyToGradeCount,
    qqNoticeText,
  };
}

/**
 * 只读 Tool 2：query_missing_checkin（实时未到名单 + QQ 群通知文案）
 */
export async function queryMissingCheckin(
  db: AgentDatabase,
  teacherId: string,
  sessionId?: string
) {
  await requireTeacherOnly(db, teacherId);

  const sessionsRes = await db
    .collection('checkinSessions')
    .where({ teacherId })
    .limit(200)
    .get();
  const sessions = (
    sessionsRes.data as Array<{
      id: string;
      title: string;
      location: string;
      participantSnapshot: string[];
      createdAt: number;
    }>
  ).sort((a, b) => b.createdAt - a.createdAt);

  const target = sessionId ? sessions.find((s) => s.id === sessionId) : sessions[0];
  if (!target) {
    return {
      session: null,
      missingStudents: [] as Array<{ userId: string; studentNo?: string; name: string }>,
      qqNoticeText: '【考勤提醒】当前暂无考勤场次记录。',
    };
  }

  const [recordsRes, leavesRes, usersRes] = await Promise.all([
    db.collection('checkinRecords').where({ sessionId: target.id }).limit(1000).get(),
    db.collection('leaveRequests').where({ sessionId: target.id, status: 'approved' }).limit(1000).get(),
    db.collection('users').where({}).limit(5000).get(),
  ]);

  const arrivedIds = new Set((recordsRes.data as Array<{ userId: string }>).map((r) => r.userId));
  const leaveIds = new Set((leavesRes.data as Array<{ userId: string }>).map((l) => l.userId));
  const userMap = new Map<string, User>();
  for (const u of usersRes.data as User[]) userMap.set(u.id, u);

  const missingStudents = target.participantSnapshot
    .filter((uid) => !arrivedIds.has(uid) && !leaveIds.has(uid))
    .map((uid) => {
      const u = userMap.get(uid);
      return {
        userId: uid,
        studentNo: u?.studentNo,
        name: u?.name ?? uid,
      };
    });

  const namesList = missingStudents.map((s) => (s.studentNo ? `${s.name}(${s.studentNo})` : s.name));
  const qqNoticeText =
    missingStudents.length === 0
      ? `【考勤播报】「${target.title}」（${target.location}）全员已到齐，点赞！`
      : `【考勤未到提醒】「${target.title}」（${target.location}）以下 ${missingStudents.length} 位同学尚未签到，请尽快处理：\n${namesList.join('、')}`;

  return {
    session: { id: target.id, title: target.title, location: target.location },
    missingStudents,
    qqNoticeText,
  };
}

/**
 * 只读 Tool 3：query_missing_submissions（未交与被退回名单 + QQ 群通知文案）
 */
export async function queryMissingSubmissions(
  db: AgentDatabase,
  teacherId: string,
  taskId?: string
) {
  await requireTeacherOnly(db, teacherId);

  const tasksRes = await db.collection('tasks').where({ teacherId }).limit(200).get();
  const tasks = (
    tasksRes.data as Array<{
      id: string;
      title: string;
      category: string;
      createdAt: number;
    }>
  ).sort((a, b) => b.createdAt - a.createdAt);

  const target = taskId ? tasks.find((t) => t.id === taskId) : tasks[0];
  if (!target) {
    return {
      task: null,
      missingStudents: [] as Array<{ userId: string; name: string; status: string }>,
      qqNoticeText: '【任务提醒】当前暂无实训或作业任务。',
    };
  }

  const [partsRes, usersRes] = await Promise.all([
    db.collection('taskParticipants').where({ taskId: target.id }).limit(1000).get(),
    db.collection('users').where({}).limit(5000).get(),
  ]);

  const userMap = new Map<string, User>();
  for (const u of usersRes.data as User[]) userMap.set(u.id, u);

  const missingStudents = (partsRes.data as Array<{ userId: string; status: string }>)
    .filter((p) => p.status === 'not_submitted' || p.status === 'returned')
    .map((p) => {
      const u = userMap.get(p.userId);
      return {
        userId: p.userId,
        studentNo: u?.studentNo,
        name: u?.name ?? p.userId,
        status: p.status,
      };
    });

  const label = target.category === 'training' ? '实训' : '作业';
  const listText = missingStudents
    .map((s) => `${s.name}${s.status === 'returned' ? '(被退回待重交)' : '(未交)'}`)
    .join('、');

  const qqNoticeText =
    missingStudents.length === 0
      ? `【${label}提醒】「${target.title}」全员已按要求提交完成！`
      : `【${label}未交/退回提醒】「${target.title}」以下 ${missingStudents.length} 位同学请抓紧提交：\n${listText}`;

  return {
    task: { id: target.id, title: target.title, category: target.category },
    missingStudents,
    qqNoticeText,
  };
}

/**
 * 写前预填 Tool 4：draft_checkin_session
 * 读取 teacherAgentPrefs 习惯记忆自动预填常用课程/组织/信标/默认宽限，
 * 写入一次性 agentActionDrafts 并返回可微调确认卡片 JSON。
 */
export async function draftCheckinSession(
  db: AgentDatabase,
  teacherId: string,
  overrides: Partial<AgentActionDraft['payload']> = {},
  now: () => number = Date.now
): Promise<{ draft: AgentActionDraft; qqNoticeText: string }> {
  await requireTeacherOnly(db, teacherId);
  const ts = now();

  const [prefsRes, coursesRes, devicesRes] = await Promise.all([
    db.collection('teacherAgentPrefs').doc(teacherId).get(),
    db.collection('courses').where({ teacherId, status: 'active' }).limit(50).get(),
    db.collection('checkinDevices').where({ ownerId: teacherId, status: 'approved' }).limit(20).get(),
  ]);

  const prefs = prefsRes.data as TeacherAgentPrefs | undefined;
  const fallbackCourse = (coursesRes.data as Course[])[0];
  const fallbackDevice = (devicesRes.data as Array<{ id: string }>)[0];

  const payload: AgentActionDraft['payload'] = {
    title: overrides.title?.trim() || '课堂考勤',
    location: overrides.location?.trim() || prefs?.defaultLocation || '教学楼教室',
    courseId: overrides.courseId ?? prefs?.defaultCourseId ?? fallbackCourse?.id,
    orgIds: overrides.orgIds ?? prefs?.defaultOrgIds,
    deviceId: overrides.deviceId ?? prefs?.defaultDeviceId ?? fallbackDevice?.id ?? '',
    onTimeGraceMinutes: overrides.onTimeGraceMinutes ?? prefs?.defaultOnTimeGraceMinutes ?? 10,
    durationMinutes: overrides.durationMinutes ?? prefs?.defaultDurationMinutes ?? 30,
  };

  const draftId = newId('draft');
  const draft: AgentActionDraft = {
    id: draftId,
    teacherId,
    actionType: 'checkin.session.create',
    payload,
    status: 'pending',
    expiresAt: ts + DRAFT_TTL_MS,
    createdAt: ts,
  };

  await db.collection('agentActionDrafts').doc(draftId).set({
    data: draft as unknown as Record<string, unknown>,
  });

  const qqNoticeText = `【考勤预告】「${payload.title}」即将在 ${payload.location} 开始，准时窗口 ${payload.onTimeGraceMinutes} 分钟，请同学们打开青柠集小程序准备打卡！`;

  return { draft, qqNoticeText };
}

/**
 * 显式确认写 Tool 5：confirm_agent_draft
 * 校验一次性 draftId 与归属教师后调用 svc-checkin 落库，更新习惯记忆并写审计日志。
 */
export async function confirmAgentDraft(
  db: AgentDatabase,
  teacherId: string,
  input: { draftId: string; overrides?: Partial<AgentActionDraft['payload']> },
  invokeCheckin: CheckinCreateInvoker,
  now: () => number = Date.now
) {
  await requireTeacherOnly(db, teacherId);
  const draftId = assertNonEmptyString(input.draftId, 'draftId');
  const ts = now();

  const confirmedDraft = await db.runTransaction(async (tx) => {
    const ref = tx.collection('agentActionDrafts').doc(draftId);
    const draft = (await ref.get()).data as AgentActionDraft | undefined;
    if (!draft) {
      throw new Error(`Agent draft ${draftId} not found`);
    }
    if (draft.teacherId !== teacherId) {
      throw new PermissionDeniedError('Draft does not belong to current teacher', 403);
    }
    if (draft.status !== 'pending') {
      throw new PermissionDeniedError(
        `Agent draft ${draftId} has already been used (${draft.status})`,
        403,
        'DRAFT_REPLAY_FORBIDDEN'
      );
    }
    if (draft.expiresAt <= ts) {
      throw new PermissionDeniedError('Agent draft has expired', 403, 'DRAFT_EXPIRED');
    }

    const mergedPayload = { ...draft.payload, ...(input.overrides ?? {}) };
    const updated: AgentActionDraft = {
      ...draft,
      payload: mergedPayload,
      status: 'confirmed',
      confirmedAt: ts,
    };
    await ref.set({ data: updated as unknown as Record<string, unknown> });
    return updated;
  });

  const p = confirmedDraft.payload;
  const createdSession = await invokeCheckin({
    teacherId,
    title: p.title,
    location: p.location,
    courseId: p.courseId,
    orgIds: p.orgIds,
    deviceId: p.deviceId,
    startAt: ts,
    onTimeDeadline: ts + p.onTimeGraceMinutes * 60_000,
    endAt: ts + p.durationMinutes * 60_000,
  });

  // 更新教师习惯记忆
  const prefs: TeacherAgentPrefs = {
    teacherId,
    ...(p.courseId ? { defaultCourseId: p.courseId } : {}),
    ...(p.orgIds ? { defaultOrgIds: p.orgIds } : {}),
    ...(p.deviceId ? { defaultDeviceId: p.deviceId } : {}),
    defaultLocation: p.location,
    defaultOnTimeGraceMinutes: p.onTimeGraceMinutes,
    defaultDurationMinutes: p.durationMinutes,
    updatedAt: ts,
  };
  await db.collection('teacherAgentPrefs').doc(teacherId).set({
    data: prefs as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId: teacherId,
    action: 'agent.draft.confirm',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: draftId,
    after: { draft: confirmedDraft, session: createdSession },
    createdAt: ts,
  });

  const qqNoticeText = `【考勤已发布】「${p.title}」\n地点：${p.location}\n准时截止：${p.onTimeGraceMinutes} 分钟内\n请同学们立即打开青柠集小程序靠近信标打卡！`;

  return {
    draft: confirmedDraft,
    session: createdSession,
    qqNoticeText,
  };
}

export const AGENT_TOOL_DEFINITIONS: ChatToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'get_teacher_daily_brief',
      description: '获取当前教师今日待办简报（待审请假、未交任务、收齐待批任务）',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_missing_checkin',
      description: '查询指定或最近一次考勤的实时未到学生名单及 QQ 群通知文案',
      parameters: { type: 'object', properties: { sessionId: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'query_missing_submissions',
      description: '查询指定或最近一次实训/作业的未交与被退回学生名单及 QQ 群通知文案',
      parameters: { type: 'object', properties: { taskId: { type: 'string' } } },
    },
  },
  {
    type: 'function',
    function: {
      name: 'draft_checkin_session',
      description: '读取教师习惯记忆预填考勤草稿卡片，等待教师确认后发布',
      parameters: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          location: { type: 'string' },
          onTimeGraceMinutes: { type: 'number' },
        },
      },
    },
  },
];

/**
 * 教师智能体对话编排入口：支持 Chat Completions Tool Calling 与无密钥本地意图路由兜底。
 */
export async function runTeacherAgentChat(
  db: AgentDatabase,
  teacherId: string,
  input: {
    message: string;
    channel?: AgentChannelType;
    llmClient?: LlmClient | null;
  }
) {
  await requireTeacherOnly(db, teacherId);
  const adapter = getChannelAdapter(input.channel ?? 'web_sidebar');
  const message = assertNonEmptyString(input.message, 'message');

  const executeTool = async (name: string, args: Record<string, unknown> = {}) => {
    switch (name) {
      case 'get_teacher_daily_brief':
        return getTeacherDailyBrief(db, teacherId);
      case 'query_missing_checkin':
        return queryMissingCheckin(
          db,
          teacherId,
          args.sessionId ? String(args.sessionId) : undefined
        );
      case 'query_missing_submissions':
        return queryMissingSubmissions(db, teacherId, args.taskId ? String(args.taskId) : undefined);
      case 'draft_checkin_session':
        return draftCheckinSession(db, teacherId, args);
      default:
        return getTeacherDailyBrief(db, teacherId);
    }
  };

  if (input.llmClient) {
    const first = await input.llmClient.complete({
      messages: [
        {
          role: 'system',
          content:
            '你是青柠集教师助教，严禁编造名单或数据，所有查询与预填必须调用提供的 Tool 获取真实结果。',
        },
        { role: 'user', content: message },
      ],
      tools: AGENT_TOOL_DEFINITIONS,
    });

    if (first.toolCalls && first.toolCalls.length > 0) {
      const tc = first.toolCalls[0];
      const args = JSON.parse(tc.argumentsJson || '{}') as Record<string, unknown>;
      const toolResult = (await executeTool(tc.name, args)) as { qqNoticeText?: string };
      return adapter.formatReply({
        text: first.content || `已执行 ${tc.name}`,
        qqNoticeText: toolResult.qqNoticeText,
        card: { tool: tc.name, data: toolResult },
      });
    }

    return adapter.formatReply({ text: first.content });
  }

  // 无外部 LLM 密钥时的确定性意图路由（直接调用真实 Tool 返回真实数据）
  let toolName = 'get_teacher_daily_brief';
  if (/发考勤|发起考勤|点名|发布考勤/.test(message)) {
    toolName = 'draft_checkin_session';
  } else if (/未到|缺勤|没签到/.test(message)) {
    toolName = 'query_missing_checkin';
  } else if (/未交|没交|退回|作业|实训/.test(message)) {
    toolName = 'query_missing_submissions';
  }

  const result = (await executeTool(toolName)) as { qqNoticeText?: string };
  return adapter.formatReply({
    text: result.qqNoticeText ?? '已为您整理最新教学数据。',
    qqNoticeText: result.qqNoticeText,
    card: { tool: toolName, data: result },
  });
}
