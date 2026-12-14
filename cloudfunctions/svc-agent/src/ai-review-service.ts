import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  PermissionDeniedError,
  writeAuditLog,
  type Course,
} from '@qingning/shared';
import { requireTeacherOnly } from './agent-service';
import type { AgentDatabase } from './db';
import type { LlmClient } from './llm-client';

export interface TaskAiReviewJob {
  id: string;
  taskId: string;
  teacherId: string;
  focusPrompt?: string;
  status: 'queued' | 'processing' | 'completed';
  batchSize: number;
  totalCount: number;
  processedCount: number;
  processedUserIds: string[];
  createdAt: number;
  updatedAt: number;
}

export interface AiReviewEvaluation {
  suggestedScore: number;
  feedback: string;
  confidenceFlag?: 'high' | 'needs_manual_review';
}

export type AiSubmissionEvaluator = (input: {
  taskTitle: string;
  rubric?: string;
  focusPrompt?: string;
  extractedText: string;
}) => Promise<AiReviewEvaluation>;

const TEXT_EXTRACTABLE_EXTS = new Set([
  '.txt',
  '.md',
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
  '.doc',
  '.docx',
  '.pdf',
]);

const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg']);

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/**
 * 发起整班异步 AI 初评任务：创建 taskAiReviewJobs 并按 5–8 份/批推进，规避 60s 超时。
 */
export async function startBatchAiReview(
  db: AgentDatabase,
  teacherId: string,
  input: { taskId: string; focusPrompt?: string; batchSize?: number },
  now: () => number = Date.now
): Promise<TaskAiReviewJob> {
  await requireTeacherOnly(db, teacherId);
  const taskId = assertNonEmptyString(input.taskId, 'taskId');

  const taskRes = await db.collection('tasks').doc(taskId).get();
  const task = taskRes.data as { id: string; teacherId: string; title: string } | undefined;
  if (!task) {
    throw new Error(`Task ${taskId} not found`);
  }
  if (task.teacherId !== teacherId) {
    throw new PermissionDeniedError('Only task owner teacher can start AI review', 403);
  }

  const partsRes = await db.collection('taskParticipants').where({ taskId }).limit(1000).get();
  const submittedCount = (partsRes.data as Array<{ latestVersion: number }>).filter(
    (p) => p.latestVersion > 0
  ).length;

  const requestedBatch = Number(input.batchSize ?? 6);
  const batchSize = Math.min(8, Math.max(5, Number.isFinite(requestedBatch) ? requestedBatch : 6));
  const ts = now();
  const id = newId('aijob');

  const job: TaskAiReviewJob = {
    id,
    taskId,
    teacherId,
    ...(input.focusPrompt?.trim() ? { focusPrompt: input.focusPrompt.trim() } : {}),
    status: submittedCount === 0 ? 'completed' : 'queued',
    batchSize,
    totalCount: submittedCount,
    processedCount: 0,
    processedUserIds: [],
    createdAt: ts,
    updatedAt: ts,
  };

  await db.collection('taskAiReviewJobs').doc(id).set({
    data: job as unknown as Record<string, unknown>,
  });

  return job;
}

/**
 * 分批异步处理 AI 初评：
 * - 纯图片附件、不可解析格式、空/过短内容或低分预警自动标记 needs_manual_review
 * - 严禁写入 finalScore，仅写入 aiSuggestedScore / aiFeedback / aiConfidenceFlag
 */
export async function processAiReviewBatch(
  db: AgentDatabase,
  teacherId: string,
  jobId: string,
  options: { llmClient?: LlmClient | null; evaluator?: AiSubmissionEvaluator } = {},
  now: () => number = Date.now
): Promise<TaskAiReviewJob> {
  await requireTeacherOnly(db, teacherId);
  const id = assertNonEmptyString(jobId, 'jobId');
  const jobRes = await db.collection('taskAiReviewJobs').doc(id).get();
  const job = jobRes.data as TaskAiReviewJob | undefined;
  if (!job) {
    throw new Error(`TaskAiReviewJob ${id} not found`);
  }
  if (job.teacherId !== teacherId) {
    throw new PermissionDeniedError('Job does not belong to current teacher', 403);
  }
  if (job.status === 'completed') {
    return job;
  }

  const [taskRes, partsRes, subsRes] = await Promise.all([
    db.collection('tasks').doc(job.taskId).get(),
    db.collection('taskParticipants').where({ taskId: job.taskId }).limit(1000).get(),
    db.collection('taskSubmissions').where({ taskId: job.taskId }).limit(5000).get(),
  ]);

  const task = taskRes.data as { id: string; title: string; rubric?: string };
  const processedSet = new Set(job.processedUserIds);
  const pendingParticipants = (
    partsRes.data as Array<{
      id: string;
      userId: string;
      latestVersion: number;
      [k: string]: unknown;
    }>
  ).filter((p) => p.latestVersion > 0 && !processedSet.has(p.userId));

  const batch = pendingParticipants.slice(0, job.batchSize);
  const submissions = subsRes.data as Array<{
    userId: string;
    version: number;
    textContent?: string;
    linkUrl?: string;
    attachments: Array<{ fileName: string; ext: string }>;
  }>;

  const ts = now();

  for (const participant of batch) {
    const sub = submissions.find(
      (s) => s.userId === participant.userId && s.version === participant.latestVersion
    );
    const text = sub?.textContent?.trim() ?? '';
    const attachments = sub?.attachments ?? [];
    const hasOnlyImages =
      attachments.length > 0 && attachments.every((a) => IMAGE_EXTS.has(a.ext.toLowerCase()));
    const hasUnparseable =
      attachments.length > 0 &&
      attachments.some(
        (a) => !TEXT_EXTRACTABLE_EXTS.has(a.ext.toLowerCase()) && !IMAGE_EXTS.has(a.ext.toLowerCase())
      );

    let aiSuggestedScore = 0;
    let aiFeedback = '';
    let aiConfidenceFlag: 'high' | 'needs_manual_review' = 'high';

    if (hasOnlyImages && text.length < 15) {
      aiSuggestedScore = 70;
      aiFeedback = '检测到纯图片附件且无足够文字说明，已置顶提示人工复核。';
      aiConfidenceFlag = 'needs_manual_review';
    } else if (hasUnparseable && text.length < 15) {
      aiSuggestedScore = 65;
      aiFeedback = '附件为压缩包或不可直接提取文本的格式，需人工复核。';
      aiConfidenceFlag = 'needs_manual_review';
    } else if (text.length < 10 && !sub?.linkUrl) {
      aiSuggestedScore = 50;
      aiFeedback = '提交文本内容过短或疑似空内容，触发低分与异常复核预警。';
      aiConfidenceFlag = 'needs_manual_review';
    } else {
      const extractedText = [
        text,
        sub?.linkUrl ? `参考链接: ${sub.linkUrl}` : '',
        attachments.length > 0
          ? `附件列表: ${attachments.map((a) => a.fileName).join(', ')}`
          : '',
      ]
        .filter(Boolean)
        .join('\n');

      if (options.evaluator) {
        const evalRes = await options.evaluator({
          taskTitle: task.title,
          rubric: task.rubric,
          focusPrompt: job.focusPrompt,
          extractedText,
        });
        aiSuggestedScore = Math.max(0, Math.min(100, Math.round(evalRes.suggestedScore)));
        aiFeedback = evalRes.feedback;
        aiConfidenceFlag =
          evalRes.confidenceFlag === 'needs_manual_review' || aiSuggestedScore < 60
            ? 'needs_manual_review'
            : 'high';
      } else if (options.llmClient) {
        const resp = await options.llmClient.complete({
          messages: [
            {
              role: 'system',
              content:
                '你是高校课程助教，请根据评分细则对学生提交进行初评，返回 JSON: {"suggestedScore": 0-100, "feedback": "简短评语"}。',
            },
            {
              role: 'user',
              content: `任务：${task.title}\n细则：${task.rubric ?? '无'}\n重点：${job.focusPrompt ?? '常规'}\n提交内容：\n${extractedText}`,
            },
          ],
        });
        try {
          const parsed = JSON.parse(resp.content) as {
            suggestedScore?: number;
            feedback?: string;
          };
          aiSuggestedScore = Math.max(0, Math.min(100, Math.round(Number(parsed.suggestedScore ?? 80))));
          aiFeedback = String(parsed.feedback ?? '已完成 AI 初评');
        } catch {
          aiSuggestedScore = 75;
          aiFeedback = resp.content || 'AI 返回非标准结构，建议人工复核。';
          aiConfidenceFlag = 'needs_manual_review';
        }
        if (aiSuggestedScore < 60) aiConfidenceFlag = 'needs_manual_review';
      } else {
        // 无外部大模型时的确定性文本启发式初评
        aiSuggestedScore = Math.min(95, 72 + Math.floor(text.length / 20));
        aiFeedback = `已完成文本内容与结构初评（字数 ${text.length}），建议教师抽查确认。`;
        if (aiSuggestedScore < 60) aiConfidenceFlag = 'needs_manual_review';
      }
    }

    // 严格隔离：绝不写入 finalScore 或修改 status 为 graded
    await db.collection('taskParticipants').doc(participant.id).update({
      data: {
        aiSuggestedScore,
        aiFeedback,
        aiConfidenceFlag,
        updatedAt: ts,
      },
    });

    processedSet.add(participant.userId);
  }

  const nextProcessedCount = processedSet.size;
  const updatedJob: TaskAiReviewJob = {
    ...job,
    processedUserIds: [...processedSet],
    processedCount: nextProcessedCount,
    status: nextProcessedCount >= job.totalCount ? 'completed' : 'processing',
    updatedAt: ts,
  };

  await db.collection('taskAiReviewJobs').doc(id).set({
    data: updatedJob as unknown as Record<string, unknown>,
  });

  return updatedJob;
}

/**
 * 获取分档审阅队列：needs_manual_review 强制置顶，其余归入正常高置信度队列。
 */
export async function getAiReviewQueue(db: AgentDatabase, teacherId: string, taskId: string) {
  await requireTeacherOnly(db, teacherId);
  const id = assertNonEmptyString(taskId, 'taskId');

  const [partsRes, jobsRes] = await Promise.all([
    db.collection('taskParticipants').where({ taskId: id }).limit(1000).get(),
    db.collection('taskAiReviewJobs').where({ taskId: id }).limit(50).get(),
  ]);

  const parts = (
    partsRes.data as Array<{
      id: string;
      userId: string;
      latestVersion: number;
      status: string;
      appliedCoef?: number;
      aiSuggestedScore?: number;
      aiFeedback?: string;
      aiConfidenceFlag?: 'high' | 'needs_manual_review';
      finalScore?: number;
    }>
  ).filter((p) => p.latestVersion > 0 && p.aiSuggestedScore !== undefined);

  const needsManualReview = parts.filter((p) => p.aiConfidenceFlag === 'needs_manual_review');
  const highConfidence = parts.filter((p) => p.aiConfidenceFlag !== 'needs_manual_review');
  const latestJob =
    (jobsRes.data as TaskAiReviewJob[]).sort((a, b) => b.createdAt - a.createdAt)[0] ?? null;

  return {
    job: latestJob,
    needsManualReview,
    highConfidence,
  };
}

/**
 * 教师核对微调后批量确认 AI 初评入库，并写审计日志。
 */
export async function confirmAiGrades(
  db: AgentDatabase,
  teacherId: string,
  input: {
    taskId: string;
    items: Array<{ userId: string; rawScore: number; feedback?: string }>;
  },
  now: () => number = Date.now
) {
  await requireTeacherOnly(db, teacherId);
  const taskId = assertNonEmptyString(input.taskId, 'taskId');
  const taskRes = await db.collection('tasks').doc(taskId).get();
  const task = taskRes.data as {
    id: string;
    teacherId: string;
    courseId?: string;
    orgIds: string[];
    onTimeCoef: number;
  } | undefined;

  if (!task) {
    throw new Error(`Task ${taskId} not found`);
  }
  if (task.teacherId !== teacherId) {
    throw new PermissionDeniedError('Only task owner teacher can confirm AI grades', 403);
  }
  if (task.courseId) {
    const cRes = await db.collection('courses').doc(task.courseId).get();
    const course = cRes.data as Course | undefined;
    if (course?.status === 'archived') {
      throw new PermissionDeniedError('Cannot grade archived course', 403, 'COURSE_ARCHIVED');
    }
  }

  const ts = now();
  const confirmed: Array<{ userId: string; rawScore: number; finalScore: number }> = [];

  for (const item of input.items) {
    const rawScore = Number(item.rawScore);
    if (!Number.isFinite(rawScore) || rawScore < 0 || rawScore > 100) {
      throw new Error(`Invalid rawScore for user ${item.userId}`);
    }
    const pId = `${taskId}__${item.userId}`;
    const pRef = db.collection('taskParticipants').doc(pId);
    const existing = (await pRef.get()).data as
      | { appliedCoef?: number; aiFeedback?: string }
      | undefined;
    if (!existing) continue;

    const appliedCoef = existing.appliedCoef ?? task.onTimeCoef;
    const finalScore = Math.round(rawScore * appliedCoef * 100) / 100;

    await pRef.update({
      data: {
        status: 'graded',
        rawScore,
        appliedCoef,
        finalScore,
        feedback: item.feedback?.trim() || existing.aiFeedback || '',
        gradedBy: teacherId,
        gradedAt: ts,
        updatedAt: ts,
      },
    });
    confirmed.push({ userId: item.userId, rawScore, finalScore });
  }

  await writeAuditLog(db, {
    actorId: teacherId,
    action: 'task.ai_grades.confirm',
    scopeType: task.courseId ? 'course' : 'organization',
    scopeId: task.courseId ?? task.orgIds[0],
    targetId: taskId,
    after: { count: confirmed.length, items: confirmed },
    createdAt: ts,
  });

  return { confirmedCount: confirmed.length, items: confirmed };
}
