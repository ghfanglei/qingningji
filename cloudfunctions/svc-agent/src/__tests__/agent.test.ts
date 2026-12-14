import { describe, expect, it } from 'vitest';
import {
  PERMISSION_CODES,
  PermissionDeniedError,
  type AuditLog,
  type PermissionGrant,
  type User,
} from '@qingning/shared';
import {
  confirmAgentDraft,
  draftCheckinSession,
  getTeacherDailyBrief,
  queryMissingCheckin,
  queryMissingSubmissions,
  runTeacherAgentChat,
} from '../agent-service';
import {
  confirmAiGrades,
  getAiReviewQueue,
  processAiReviewBatch,
  startBatchAiReview,
} from '../ai-review-service';
import type { AgentDatabase } from '../db';
import type { LlmClient } from '../llm-client';

function createInMemoryAgentDb(): {
  db: AgentDatabase;
  tables: Map<string, Map<string, Record<string, unknown>>>;
} {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  let txChain = Promise.resolve();

  const getTable = (name: string) => {
    let table = tables.get(name);
    if (!table) {
      table = new Map();
      tables.set(name, table);
    }
    return table;
  };

  const db: AgentDatabase = {
    collection(name: string) {
      const table = getTable(name);
      return {
        doc(id: string) {
          return {
            async get() {
              const row = table.get(id);
              return { data: row ? { ...row } : undefined };
            },
            async set({ data }) {
              table.set(id, { ...data });
            },
            async update({ data }) {
              const prev = table.get(id);
              if (!prev) throw new Error(`Document ${name}/${id} not found`);
              table.set(id, { ...prev, ...data });
            },
            async remove() {
              table.delete(id);
            },
          };
        },
        async add({ data }) {
          const id = String(data.id ?? `doc_${table.size + 1}`);
          table.set(id, { ...data, id });
          return { id };
        },
        where(query: Record<string, unknown>) {
          let limitCount = Infinity;
          const ref = {
            limit(n: number) {
              limitCount = n;
              return ref;
            },
            async get() {
              const matched: Record<string, unknown>[] = [];
              for (const row of table.values()) {
                const isMatch = Object.entries(query).every(([k, v]) => row[k] === v);
                if (isMatch) {
                  matched.push({ ...row });
                  if (matched.length >= limitCount) break;
                }
              }
              return { data: matched };
            },
          };
          return ref;
        },
      };
    },
    runTransaction<T>(work: (tx: AgentDatabase) => Promise<T>): Promise<T> {
      const run = txChain.then(() => work(db));
      txChain = run.then(
        () => undefined,
        () => undefined
      );
      return run;
    },
  };

  return { db, tables };
}

async function seedAgentFixtures(db: AgentDatabase) {
  const now = 1_700_000_000_000;
  const users: User[] = [
    {
      id: 'usr_teacher',
      name: '张老师',
      baseRole: 'teacher',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'usr_officer',
      name: '班干部',
      studentNo: '2026001',
      baseRole: 'student',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'usr_student',
      name: '普通学生',
      studentNo: '2026002',
      baseRole: 'student',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
  ];
  for (const u of users) {
    await db.collection('users').doc(u.id).set({ data: u as unknown as Record<string, unknown> });
  }

  // 即使班干部拥有部分课程权限，也严禁调用教师专属智能体
  const grant: PermissionGrant = {
    id: 'g_officer',
    userId: 'usr_officer',
    scopeType: 'course',
    scopeId: 'crs_1',
    permissions: [PERMISSION_CODES.CHECKIN_SESSION_CREATE, PERMISSION_CODES.TASK_GRADE],
    grantedBy: 'usr_teacher',
    expiresAt: null,
    revokedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await db.collection('permissionGrants').doc(grant.id).set({ data: grant as unknown as Record<string, unknown> });
}

describe('svc-agent 权限隔离、习惯记忆预填、防重放确认与 QQ 群文案', () => {
  it('班干部与学生调用智能体一律返回 403 TEACHER_ONLY_FORBIDDEN', async () => {
    const { db } = createInMemoryAgentDb();
    await seedAgentFixtures(db);

    await expect(getTeacherDailyBrief(db, 'usr_officer')).rejects.toThrowError(
      PermissionDeniedError
    );
    await expect(getTeacherDailyBrief(db, 'usr_student')).rejects.toThrowError(
      PermissionDeniedError
    );
    await expect(
      runTeacherAgentChat(db, 'usr_officer', { message: '查看今日待办' })
    ).rejects.toThrowError(PermissionDeniedError);
  });

  it('读取习惯记忆预填考勤草稿，一次性 confirm 防重放并写审计日志，同时生成 QQ 群文案', async () => {
    const { db, tables } = createInMemoryAgentDb();
    await seedAgentFixtures(db);

    await db.collection('teacherAgentPrefs').doc('usr_teacher').set({
      data: {
        teacherId: 'usr_teacher',
        defaultCourseId: 'crs_1',
        defaultDeviceId: 'dev_1',
        defaultLocation: '一教 401',
        defaultOnTimeGraceMinutes: 15,
        defaultDurationMinutes: 45,
        updatedAt: 1_700_000_000_000,
      },
    });

    const { draft, qqNoticeText } = await draftCheckinSession(db, 'usr_teacher', {
      title: '编译原理第 5 讲',
    });
    expect(draft.payload.location).toBe('一教 401');
    expect(draft.payload.deviceId).toBe('dev_1');
    expect(draft.payload.onTimeGraceMinutes).toBe(15);
    expect(qqNoticeText).toContain('编译原理第 5 讲');

    let checkinCalled = 0;
    const confirmed = await confirmAgentDraft(
      db,
      'usr_teacher',
      { draftId: draft.id },
      async (input) => {
        checkinCalled += 1;
        return { id: 'chk_created_1', ...input };
      }
    );
    expect(checkinCalled).toBe(1);
    expect(confirmed.session.id).toBe('chk_created_1');
    expect(confirmed.qqNoticeText).toContain('一教 401');

    // 同一 draftId 二次重放确认被拒绝
    await expect(
      confirmAgentDraft(db, 'usr_teacher', { draftId: draft.id }, async () => ({}))
    ).rejects.toThrowError(PermissionDeniedError);
    expect(checkinCalled).toBe(1);

    const logs = [...(tables.get('auditLogs')?.values() ?? [])] as unknown as AuditLog[];
    expect(logs.some((l) => l.action === 'agent.draft.confirm' && l.targetId === draft.id)).toBe(true);
  });

  it('只读 Tool 返回真实未到与未交名单，LLM Tool Call 与 Voice-in/UI-out 适配器正常', async () => {
    const { db } = createInMemoryAgentDb();
    await seedAgentFixtures(db);

    await db.collection('checkinSessions').doc('chk_1').set({
      data: {
        id: 'chk_1',
        teacherId: 'usr_teacher',
        title: '早读点名',
        location: '二教 101',
        participantSnapshot: ['usr_officer', 'usr_student'],
        createdAt: 100,
      },
    });
    await db.collection('checkinRecords').doc('chk_1__usr_officer').set({
      data: { sessionId: 'chk_1', userId: 'usr_officer', status: 'on_time' },
    });

    await db.collection('tasks').doc('tsk_1').set({
      data: {
        id: 'tsk_1',
        teacherId: 'usr_teacher',
        category: 'homework',
        title: '实验报告1',
        createdAt: 100,
      },
    });
    await db.collection('taskParticipants').doc('tsk_1__usr_student').set({
      data: { taskId: 'tsk_1', userId: 'usr_student', status: 'returned' },
    });

    const missingCheckin = await queryMissingCheckin(db, 'usr_teacher');
    expect(missingCheckin.missingStudents.map((s) => s.userId)).toEqual(['usr_student']);
    expect(missingCheckin.qqNoticeText).toContain('普通学生');

    const missingSubs = await queryMissingSubmissions(db, 'usr_teacher');
    expect(missingSubs.missingStudents[0].status).toBe('returned');
    expect(missingSubs.qqNoticeText).toContain('被退回待重交');

    const mockLlm: LlmClient = {
      async complete() {
        return {
          content: '已为您查询未到名单',
          toolCalls: [{ id: 'tc_1', name: 'query_missing_checkin', argumentsJson: '{}' }],
        };
      },
    };
    const voiceReply = await runTeacherAgentChat(db, 'usr_teacher', {
      message: '帮我看看谁没签到',
      channel: 'miniprogram_voice',
      llmClient: mockLlm,
    });
    expect(voiceReply.channel).toBe('miniprogram_voice');
    expect(voiceReply.qqNoticeText).toContain('普通学生');
  });
});

describe('svc-agent 整班异步 AI 初评队列、纯图片异常置顶与未确认隔离', () => {
  it('按 5 份/批推进进度，纯图片归类为 needs_manual_review，未确认前不写入 finalScore', async () => {
    const { db, tables } = createInMemoryAgentDb();
    await seedAgentFixtures(db);

    await db.collection('tasks').doc('tsk_ai').set({
      data: {
        id: 'tsk_ai',
        teacherId: 'usr_teacher',
        category: 'training',
        title: 'AI 初评实训',
        orgIds: ['org_1'],
        onTimeCoef: 1.0,
        createdAt: 100,
      },
    });

    // 7 份提交：前 6 份为正常文本，第 7 份为纯图片无文字
    for (let i = 1; i <= 7; i++) {
      const uid = `stu_${i}`;
      await db.collection('taskParticipants').doc(`tsk_ai__${uid}`).set({
        data: {
          id: `tsk_ai__${uid}`,
          taskId: 'tsk_ai',
          userId: uid,
          latestVersion: 1,
          status: 'submitted',
          appliedCoef: 1.0,
        },
      });
      await db.collection('taskSubmissions').doc(`tsk_ai__${uid}__v1`).set({
        data: {
          taskId: 'tsk_ai',
          userId: uid,
          version: 1,
          textContent: i === 7 ? '' : `这是学生 ${i} 的完整实验报告与代码分析说明，逻辑清晰。`,
          attachments:
            i === 7 ? [{ fileName: 'screenshot.png', ext: '.png' }] : [{ fileName: 'main.ts', ext: '.ts' }],
        },
      });
    }

    const job = await startBatchAiReview(db, 'usr_teacher', {
      taskId: 'tsk_ai',
      batchSize: 5,
    });
    expect(job.totalCount).toBe(7);
    expect(job.batchSize).toBe(5);

    const afterBatch1 = await processAiReviewBatch(db, 'usr_teacher', job.id);
    expect(afterBatch1.processedCount).toBe(5);
    expect(afterBatch1.status).toBe('processing');

    const afterBatch2 = await processAiReviewBatch(db, 'usr_teacher', job.id);
    expect(afterBatch2.processedCount).toBe(7);
    expect(afterBatch2.status).toBe('completed');

    // 未确认前，所有参与者严禁有 finalScore
    const parts = [...(tables.get('taskParticipants')?.values() ?? [])];
    expect(parts.every((p) => p.finalScore === undefined && p.status === 'submitted')).toBe(true);

    // 审阅队列：第 7 位纯图片同学必须归入置顶的 needsManualReview
    const queue = await getAiReviewQueue(db, 'usr_teacher', 'tsk_ai');
    expect(queue.needsManualReview.map((p) => p.userId)).toEqual(['stu_7']);
    expect(queue.highConfidence).toHaveLength(6);

    // 教师核对微调后批量确认入库
    const confirmRes = await confirmAiGrades(db, 'usr_teacher', {
      taskId: 'tsk_ai',
      items: [
        { userId: 'stu_1', rawScore: 92, feedback: '很好' },
        { userId: 'stu_7', rawScore: 85, feedback: '人工核验截图通过' },
      ],
    });
    expect(confirmRes.confirmedCount).toBe(2);

    const p7 = (await db.collection('taskParticipants').doc('tsk_ai__stu_7').get()).data as {
      finalScore?: number;
      status?: string;
    };
    expect(p7.finalScore).toBe(85);
    expect(p7.status).toBe('graded');
  });
});
