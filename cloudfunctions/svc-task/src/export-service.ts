import {
  PERMISSION_CODES,
  requirePermission,
  type Course,
  type OrgMember,
  type User,
} from '@qingning/shared';
import type { TaskDatabase } from './db';
import { loadTaskPermissionContext } from './permission-context';
import type { TaskDefinition, TaskParticipant } from './task-service';

export interface ExportSheet {
  name: string;
  rows: Array<Array<string | number>>;
}

export interface ExportReportInput {
  courseId?: string;
  orgId?: string;
  checkinSessionIds: string[];
  trainingTaskIds: string[];
  homeworkTaskIds: string[];
}

export interface ExportAggregationSource {
  students: Array<{ userId: string; studentNo: string; name: string }>;
  checkinSessions: Array<{ id: string; title: string; participantSnapshot: string[] }>;
  checkinRecords: Array<{ sessionId: string; userId: string; status: string; checkedInAt?: number }>;
  leaveRequests: Array<{ sessionId: string; userId: string; status: string }>;
  trainingTasks: TaskDefinition[];
  homeworkTasks: TaskDefinition[];
  participants: TaskParticipant[];
  scopeLabel: string;
}

/**
 * 纯函数聚合生成五合一综合报表工作表：
 * 1. 逐人综合总览
 * 2. 考勤与请假明细
 * 3. 实训提交与得分明细
 * 4. 作业提交与得分明细
 * 5. 统计口径与导出时间说明
 */
export function buildFiveInOneReportSheets(
  source: ExportAggregationSource,
  exportedAt: number = Date.now()
): ExportSheet[] {
  const overviewRows: Array<Array<string | number>> = [
    [
      '学号',
      '姓名',
      '准时次数',
      '迟到次数',
      '请假次数',
      '缺勤次数',
      '出勤率(%)',
      '实训已交数',
      '实训均分',
      '作业已交数',
      '作业均分',
    ],
  ];
  const checkinDetailRows: Array<Array<string | number>> = [
    ['学号', '姓名', '考勤场次', '状态', '签到时间'],
  ];
  const trainingDetailRows: Array<Array<string | number>> = [
    ['学号', '姓名', '实训任务', '状态', '版本', '是否准时', '原始分', '系数', '最终得分'],
  ];
  const homeworkDetailRows: Array<Array<string | number>> = [
    ['学号', '姓名', '作业任务', '状态', '版本', '是否准时', '原始分', '系数', '最终得分'],
  ];

  const recordMap = new Map<string, { status: string; checkedInAt?: number }>();
  for (const r of source.checkinRecords) {
    recordMap.set(`${r.sessionId}__${r.userId}`, r);
  }
  const leaveMap = new Map<string, string>();
  for (const l of source.leaveRequests) {
    leaveMap.set(`${l.sessionId}__${l.userId}`, l.status);
  }
  const partMap = new Map<string, TaskParticipant>();
  for (const p of source.participants) {
    partMap.set(`${p.taskId}__${p.userId}`, p);
  }

  for (const student of source.students) {
    let onTime = 0;
    let late = 0;
    let leave = 0;
    let absent = 0;

    for (const session of source.checkinSessions) {
      if (!session.participantSnapshot.includes(student.userId)) continue;
      const key = `${session.id}__${student.userId}`;
      const rec = recordMap.get(key);
      let statusLabel = '缺勤';
      if (rec?.status === 'on_time') {
        onTime += 1;
        statusLabel = '准时';
      } else if (rec?.status === 'late') {
        late += 1;
        statusLabel = '迟到';
      } else if (leaveMap.get(key) === 'approved') {
        leave += 1;
        statusLabel = '已准假';
      } else {
        absent += 1;
      }

      checkinDetailRows.push([
        student.studentNo,
        student.name,
        session.title,
        statusLabel,
        rec?.checkedInAt ? new Date(rec.checkedInAt).toISOString() : '',
      ]);
    }

    const totalSessions = onTime + late + leave + absent;
    const attendanceRate =
      totalSessions > 0 ? Math.round(((onTime + late) / totalSessions) * 10000) / 100 : 100;

    const aggregateTaskCategory = (
      tasks: TaskDefinition[],
      detailRows: Array<Array<string | number>>
    ) => {
      let submittedCount = 0;
      const scores: number[] = [];
      for (const task of tasks) {
        if (!task.participantSnapshot.includes(student.userId)) continue;
        const p = partMap.get(`${task.id}__${student.userId}`);
        const hasSubmitted = Boolean(p && p.latestVersion > 0);
        if (hasSubmitted) submittedCount += 1;
        if (p && typeof p.finalScore === 'number') scores.push(p.finalScore);

        detailRows.push([
          student.studentNo,
          student.name,
          task.title,
          p?.status ?? 'not_submitted',
          p?.latestVersion ?? 0,
          p?.isOnTime === true ? '准时' : p?.isOnTime === false ? '延期' : '',
          p?.rawScore ?? '',
          p?.appliedCoef ?? '',
          p?.finalScore ?? '',
        ]);
      }
      const avgScore =
        scores.length > 0
          ? Math.round((scores.reduce((a, b) => a + b, 0) / scores.length) * 100) / 100
          : 0;
      return { submittedCount, avgScore };
    };

    const trainingAgg = aggregateTaskCategory(source.trainingTasks, trainingDetailRows);
    const homeworkAgg = aggregateTaskCategory(source.homeworkTasks, homeworkDetailRows);

    overviewRows.push([
      student.studentNo,
      student.name,
      onTime,
      late,
      leave,
      absent,
      attendanceRate,
      trainingAgg.submittedCount,
      trainingAgg.avgScore,
      homeworkAgg.submittedCount,
      homeworkAgg.avgScore,
    ]);
  }

  const infoRows: Array<Array<string | number>> = [
    ['说明项', '内容'],
    ['导出时间', new Date(exportedAt).toISOString()],
    ['导出范围', source.scopeLabel],
    ['纳入考勤场次数', source.checkinSessions.length],
    ['纳入实训任务数', source.trainingTasks.length],
    ['纳入作业任务数', source.homeworkTasks.length],
    ['出勤率口径', '(准时次数 + 迟到次数) / 纳入考勤总场次 * 100%'],
    ['任务得分口径', '最终得分 = 原始分 * 准时或延期系数；均分按已批改任务计算'],
  ];

  return [
    { name: '逐人综合总览', rows: overviewRows },
    { name: '考勤与请假明细', rows: checkinDetailRows },
    { name: '实训提交与得分明细', rows: trainingDetailRows },
    { name: '作业提交与得分明细', rows: homeworkDetailRows },
    { name: '统计口径与导出时间说明', rows: infoRows },
  ];
}

/**
 * 聚合五合一综合报表数据并生成 5 个工作表结构。
 */
export async function exportFiveInOneReport(
  db: TaskDatabase,
  actorId: string,
  input: ExportReportInput,
  now: () => number = Date.now
): Promise<{ sheets: ExportSheet[] }> {
  const ts = now();
  let course: Course | undefined;
  if (input.courseId) {
    const cRes = await db.collection('courses').doc(input.courseId).get();
    course = cRes.data as Course | undefined;
  }

  const ctx = await loadTaskPermissionContext(db, actorId, {
    courseTeacherId: course?.teacherId,
    courseStatus: course?.status,
    now: ts,
  });

  if (input.courseId) {
    requirePermission(ctx, {
      permission: PERMISSION_CODES.STATS_EXPORT,
      scopeType: 'course',
      scopeId: input.courseId,
      isWrite: false,
    });
  } else if (input.orgId) {
    if (ctx.user?.baseRole !== 'teacher' && ctx.user?.baseRole !== 'system_admin') {
      requirePermission(ctx, {
        permission: PERMISSION_CODES.STATS_EXPORT,
        scopeType: 'organization',
        scopeId: input.orgId,
        isWrite: false,
      });
    }
  } else {
    requirePermission(ctx, {
      permission: PERMISSION_CODES.STATS_EXPORT,
      scopeType: 'platform',
      scopeId: 'platform',
      isWrite: false,
    });
  }

  const [usersRes, membersRes, sessionsRes, recordsRes, leavesRes, tasksRes, partsRes] =
    await Promise.all([
      db.collection('users').where({ baseRole: 'student' }).limit(5000).get(),
      db.collection('orgMembers').where({}).limit(10000).get(),
      db.collection('checkinSessions').where({}).limit(500).get(),
      db.collection('checkinRecords').where({}).limit(10000).get(),
      db.collection('leaveRequests').where({}).limit(5000).get(),
      db.collection('tasks').where({}).limit(500).get(),
      db.collection('taskParticipants').where({}).limit(10000).get(),
    ]);

  const sessionIdSet = new Set(input.checkinSessionIds);
  const trainingIdSet = new Set(input.trainingTaskIds);
  const homeworkIdSet = new Set(input.homeworkTaskIds);

  const checkinSessions = (
    sessionsRes.data as Array<{ id: string; title: string; participantSnapshot: string[] }>
  ).filter((s) => sessionIdSet.has(s.id));

  const allTasks = tasksRes.data as TaskDefinition[];
  const trainingTasks = allTasks.filter((t) => t.category === 'training' && trainingIdSet.has(t.id));
  const homeworkTasks = allTasks.filter((t) => t.category === 'homework' && homeworkIdSet.has(t.id));

  const targetUserIds = new Set<string>();
  if (input.orgId) {
    for (const m of membersRes.data as OrgMember[]) {
      if (m.orgId === input.orgId) targetUserIds.add(m.userId);
    }
  } else {
    for (const s of checkinSessions) {
      for (const uid of s.participantSnapshot) targetUserIds.add(uid);
    }
    for (const t of [...trainingTasks, ...homeworkTasks]) {
      for (const uid of t.participantSnapshot) targetUserIds.add(uid);
    }
  }

  const students = (usersRes.data as User[])
    .filter((u) => targetUserIds.has(u.id))
    .sort((a, b) => (a.studentNo ?? a.id).localeCompare(b.studentNo ?? b.id))
    .map((u) => ({
      userId: u.id,
      studentNo: u.studentNo ?? u.id,
      name: u.name,
    }));

  const sheets = buildFiveInOneReportSheets(
    {
      students,
      checkinSessions,
      checkinRecords: recordsRes.data as Array<{
        sessionId: string;
        userId: string;
        status: string;
        checkedInAt?: number;
      }>,
      leaveRequests: leavesRes.data as Array<{
        sessionId: string;
        userId: string;
        status: string;
      }>,
      trainingTasks,
      homeworkTasks,
      participants: partsRes.data as TaskParticipant[],
      scopeLabel: course ? `课程：${course.name}` : input.orgId ? `组织：${input.orgId}` : '自定义汇总',
    },
    ts
  );

  return { sheets };
}
