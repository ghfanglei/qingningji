import { describe, expect, it } from 'vitest';
import {
  PermissionDeniedError,
  type AuditLog,
  type Course,
  type Organization,
  type OrgMember,
  type User,
} from '@qingning/shared';
import type { TaskDatabase } from '../db';
import { getTemporaryFilePreviewUrl, registerPrivateFile } from '../file-service';
import {
  createTask,
  gradeTaskSubmission,
  returnTaskSubmission,
  submitTaskWork,
} from '../task-service';

function createInMemoryTaskDb(): {
  db: TaskDatabase;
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

  const db: TaskDatabase = {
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
    runTransaction<T>(work: (tx: TaskDatabase) => Promise<T>): Promise<T> {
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

async function seedFixtures(db: TaskDatabase) {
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
      id: 'usr_stu_1',
      name: '学生甲',
      studentNo: '2026001',
      baseRole: 'student',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'usr_stu_2',
      name: '学生乙',
      studentNo: '2026002',
      baseRole: 'student',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'usr_outsider',
      name: '非本班学生',
      studentNo: '2026999',
      baseRole: 'student',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
  ];
  for (const u of users) {
    await db.collection('users').doc(u.id).set({ data: u as unknown as Record<string, unknown> });
  }

  const org: Organization = {
    id: 'org_1',
    name: '软工2601班',
    category: '教学班级',
    createdBy: 'usr_teacher',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  await db.collection('organizations').doc(org.id).set({ data: org as unknown as Record<string, unknown> });

  const course: Course = {
    id: 'crs_1',
    teacherId: 'usr_teacher',
    name: 'TypeScript 实训',
    semester: '2026-2027-1',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  await db.collection('courses').doc(course.id).set({ data: course as unknown as Record<string, unknown> });
  await db.collection('courseOrgs').doc('crs_1__org_1').set({
    data: { id: 'crs_1__org_1', courseId: 'crs_1', orgId: 'org_1', boundBy: 'usr_teacher', createdAt: now },
  });

  for (const uid of ['usr_stu_1', 'usr_stu_2']) {
    const m: OrgMember = { id: `org_1__${uid}`, orgId: 'org_1', userId: uid, joinedAt: now };
    await db.collection('orgMembers').doc(m.id).set({ data: m as unknown as Record<string, unknown> });
  }
}

describe('svc-task 多版本递增、附件校验与幂等提交', () => {
  it('校验附件大小(≤5MB)与白名单后缀，事务递增 latestVersion 且 idempotencyKey 防重复写入', async () => {
    const { db, tables } = createInMemoryTaskDb();
    await seedFixtures(db);

    const onTimeDeadline = 1_700_000_500_000;
    const task = await createTask(db, 'usr_teacher', {
      category: 'training',
      title: '实训1：实现权限引擎',
      courseId: 'crs_1',
      onTimeDeadline,
      allowLate: true,
      lateDeadline: onTimeDeadline + 3_600_000,
      onTimeCoef: 1.0,
      lateCoef: 0.8,
    });

    // 非法后缀被拒
    await expect(
      submitTaskWork(
        db,
        'usr_stu_1',
        {
          taskId: task.id,
          attachments: [{ fileId: 'f_exe', fileName: 'virus.exe', sizeBytes: 1024 }],
        },
        () => onTimeDeadline - 10_000
      )
    ).rejects.toThrowError(/whitelist/i);

    // 超出 5MB 被拒
    await expect(
      submitTaskWork(
        db,
        'usr_stu_1',
        {
          taskId: task.id,
          attachments: [{ fileId: 'f_big', fileName: 'report.pdf', sizeBytes: 6 * 1024 * 1024 }],
        },
        () => onTimeDeadline - 10_000
      )
    ).rejects.toThrowError(/5MB/i);

    // 第 1 次提交（携带幂等键）-> version 1
    const v1 = await submitTaskWork(
      db,
      'usr_stu_1',
      {
        taskId: task.id,
        textContent: '第一版代码说明',
        attachments: [{ fileId: 'f_1', fileName: 'main.ts', sizeBytes: 2048 }],
        idempotencyKey: 'idem-key-1',
      },
      () => onTimeDeadline - 10_000
    );
    expect(v1.deduplicated).toBe(false);
    expect(v1.participant.latestVersion).toBe(1);
    expect(v1.submission.version).toBe(1);

    // 相同幂等键重放 -> 去重不递增版本号
    const v1Dup = await submitTaskWork(
      db,
      'usr_stu_1',
      {
        taskId: task.id,
        textContent: '第一版代码说明',
        idempotencyKey: 'idem-key-1',
      },
      () => onTimeDeadline - 5_000
    );
    expect(v1Dup.deduplicated).toBe(true);
    expect(v1Dup.participant.latestVersion).toBe(1);

    // 第 2 次提交（新版本）-> version 2，且 v1 不可覆盖保留
    const v2 = await submitTaskWork(
      db,
      'usr_stu_1',
      {
        taskId: task.id,
        textContent: '第二版优化',
        idempotencyKey: 'idem-key-2',
      },
      () => onTimeDeadline - 2_000
    );
    expect(v2.participant.latestVersion).toBe(2);
    expect(tables.get('taskSubmissions')?.size).toBe(2);
  });
});

describe('svc-task 退回准时资格判定、计分公式与私有附件预览', () => {
  it('退回勾选 preserveOnTimeOnResubmit=true 时截止后重交仍按准时系数(1.0)计分；未勾选则按重交服务端时间(0.8)计分', async () => {
    const { db, tables } = createInMemoryTaskDb();
    await seedFixtures(db);

    const onTimeDeadline = 1_700_000_500_000;
    const lateDeadline = onTimeDeadline + 3_600_000;
    const task = await createTask(db, 'usr_teacher', {
      category: 'homework',
      title: '作业1：设计模式总结',
      courseId: 'crs_1',
      onTimeDeadline,
      allowLate: true,
      lateDeadline,
      onTimeCoef: 1.0,
      lateCoef: 0.8,
    });

    // 学生甲和学生乙均在准时截止前提交 v1
    await submitTaskWork(
      db,
      'usr_stu_1',
      { taskId: task.id, textContent: '甲 v1' },
      () => onTimeDeadline - 10_000
    );
    await submitTaskWork(
      db,
      'usr_stu_2',
      { taskId: task.id, textContent: '乙 v1' },
      () => onTimeDeadline - 10_000
    );

    // 教师退回学生甲（保留准时资格）、退回学生乙（不保留准时资格）
    await returnTaskSubmission(db, 'usr_teacher', {
      taskId: task.id,
      targetUserId: 'usr_stu_1',
      preserveOnTimeOnResubmit: true,
      reason: '补充类图即可',
    });
    await returnTaskSubmission(db, 'usr_teacher', {
      taskId: task.id,
      targetUserId: 'usr_stu_2',
      preserveOnTimeOnResubmit: false,
      reason: '内容过于简略需重写',
    });

    // 均在准时截止后（但在延期截止前）重交 v2
    const resubmitTime = onTimeDeadline + 60_000;
    const res1 = await submitTaskWork(
      db,
      'usr_stu_1',
      { taskId: task.id, textContent: '甲 v2 补充类图' },
      () => resubmitTime
    );
    const res2 = await submitTaskWork(
      db,
      'usr_stu_2',
      { taskId: task.id, textContent: '乙 v2 重写' },
      () => resubmitTime
    );

    expect(res1.submission.isOnTime).toBe(true);
    expect(res1.submission.appliedCoef).toBe(1.0);
    expect(res2.submission.isOnTime).toBe(false);
    expect(res2.submission.appliedCoef).toBe(0.8);

    // 教师录入原始分 90：甲得 90 * 1.0 = 90，乙得 90 * 0.8 = 72
    const graded1 = await gradeTaskSubmission(db, 'usr_teacher', {
      taskId: task.id,
      targetUserId: 'usr_stu_1',
      rawScore: 90,
      feedback: '优秀',
    });
    const graded2 = await gradeTaskSubmission(db, 'usr_teacher', {
      taskId: task.id,
      targetUserId: 'usr_stu_2',
      rawScore: 90,
      feedback: '重交按延期系数折算',
    });

    expect(graded1.finalScore).toBe(90);
    expect(graded2.finalScore).toBe(72);

    // 未归档课程可改分并记审计日志
    const regraded1 = await gradeTaskSubmission(db, 'usr_teacher', {
      taskId: task.id,
      targetUserId: 'usr_stu_1',
      rawScore: 95,
      reason: '复核加分',
    });
    expect(regraded1.finalScore).toBe(95);

    const logs = [...(tables.get('auditLogs')?.values() ?? [])] as unknown as AuditLog[];
    expect(logs.filter((l) => l.action === 'task.submission.grade')).toHaveLength(3);
  });

  it('私有附件预览校验归属权限，非相关学生禁止预览(403)', async () => {
    const { db } = createInMemoryTaskDb();
    await seedFixtures(db);

    await registerPrivateFile(db, 'usr_stu_1', {
      fileId: 'cloud://env/private/stu1.pdf',
      fileName: 'stu1.pdf',
      sizeBytes: 1024,
      scopeType: 'course',
      scopeId: 'crs_1',
    });

    const signer = async (id: string) => `https://signed.example.com/${encodeURIComponent(id)}`;

    // 本人可预览
    const selfUrl = await getTemporaryFilePreviewUrl(
      db,
      'usr_stu_1',
      'cloud://env/private/stu1.pdf',
      signer
    );
    expect(selfUrl.url).toContain('https://signed.example.com/');

    // 授课教师可预览
    const teacherUrl = await getTemporaryFilePreviewUrl(
      db,
      'usr_teacher',
      'cloud://env/private/stu1.pdf',
      signer
    );
    expect(teacherUrl.url).toContain('https://signed.example.com/');

    // 非相关学生禁止预览
    await expect(
      getTemporaryFilePreviewUrl(db, 'usr_outsider', 'cloud://env/private/stu1.pdf', signer)
    ).rejects.toThrowError(PermissionDeniedError);
  });
});
