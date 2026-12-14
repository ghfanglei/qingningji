import { describe, expect, it } from 'vitest';
import {
  PermissionDeniedError,
  type AuditLog,
  type OrgMember,
  type User,
} from '@qingning/shared';
import { bindCourseOrg, createCourse } from '../course-service';
import type { CoreDatabase } from '../db';
import { createOrganization } from '../org-service';
import {
  claimStudentIdentity,
  commitRosterImport,
  getMyOrganizationsAndCourses,
  listRosterStudents,
  previewRosterImport,
  unbindStudentIdentity,
} from '../roster-service';
import { silentLogin } from '../silent-login';

function createInMemoryCoreDb(): {
  db: CoreDatabase;
  tables: Map<string, Map<string, Record<string, unknown>>>;
} {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();

  const getTable = (name: string) => {
    let table = tables.get(name);
    if (!table) {
      table = new Map();
      tables.set(name, table);
    }
    return table;
  };

  const db: CoreDatabase = {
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
    async runTransaction<T>(work: (tx: CoreDatabase) => Promise<T>): Promise<T> {
      return work(db);
    },
  };

  return { db, tables };
}

async function seedActors(db: CoreDatabase) {
  const now = 1_700_000_000_000;
  const users: User[] = [
    {
      id: 'usr_admin',
      name: '系统管理员',
      baseRole: 'system_admin',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'usr_teacher',
      name: '陈老师',
      baseRole: 'teacher',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
  ];
  for (const user of users) {
    await db
      .collection('users')
      .doc(user.id)
      .set({ data: user as unknown as Record<string, unknown> });
  }
}

describe('svc-core Excel 名册智能导入、合并与冲突拦截', () => {
  it('学号已存在且姓名一致时自动合并追加新组织，保留原组织关系', async () => {
    const { db, tables } = createInMemoryCoreDb();
    await seedActors(db);

    // 第一次导入：计科2601班
    const preview1 = await previewRosterImport(db, 'usr_teacher', [
      { studentNo: '20260101', name: '林小柠', orgName: '计科2601班' },
      { studentNo: '20260102', name: '张同学', orgName: '计科2601班' },
    ]);
    expect(preview1.canCommit).toBe(true);
    expect(preview1.summary).toEqual({
      totalRows: 2,
      newStudentCount: 2,
      mergeStudentCount: 0,
      newOrgCount: 1,
      conflictCount: 0,
    });

    const commit1 = await commitRosterImport(db, 'usr_teacher', [
      { studentNo: '20260101', name: '林小柠', orgName: '计科2601班' },
      { studentNo: '20260102', name: '张同学', orgName: '计科2601班' },
    ]);
    expect(commit1.createdUserIds).toHaveLength(2);
    expect(commit1.createdOrgIds).toHaveLength(1);

    // 第二次导入：林小柠加入「算法竞赛社」，学号一致姓名一致 -> 智能合并
    const preview2 = await previewRosterImport(db, 'usr_teacher', [
      { studentNo: '20260101', name: '林小柠', orgName: '算法竞赛社' },
      { studentNo: '20260103', name: '李同学', orgName: '算法竞赛社' },
    ]);
    expect(preview2.canCommit).toBe(true);
    expect(preview2.summary.mergeStudentCount).toBe(1);
    expect(preview2.summary.newStudentCount).toBe(1);
    expect(preview2.summary.newOrgCount).toBe(1);

    const commit2 = await commitRosterImport(db, 'usr_teacher', [
      { studentNo: '20260101', name: '林小柠', orgName: '算法竞赛社' },
      { studentNo: '20260103', name: '李同学', orgName: '算法竞赛社' },
    ]);
    expect(commit2.mergedUserIds).toHaveLength(1);
    expect(commit2.createdUserIds).toHaveLength(1);

    const linUserId = commit1.createdUserIds[0];
    const members = [...(tables.get('orgMembers')?.values() ?? [])] as unknown as OrgMember[];
    const linMemberships = members.filter((m) => m.userId === linUserId);
    expect(linMemberships).toHaveLength(2);
  });

  it('学号相同但姓名不同时在预览阶段 100% 标红拦截，禁止提交写入半截脏数据', async () => {
    const { db, tables } = createInMemoryCoreDb();
    await seedActors(db);

    await commitRosterImport(db, 'usr_teacher', [
      { studentNo: '20260201', name: '王小明', orgName: '软工2601班' },
    ]);

    const userCountBefore = tables.get('users')?.size ?? 0;
    const orgCountBefore = tables.get('organizations')?.size ?? 0;

    // 混合 1 条正常新学生 + 1 条学号冲突行
    const conflictRows = [
      { studentNo: '20260202', name: '赵正常', orgName: '软工2602班' },
      { studentNo: '20260201', name: '王大明', orgName: '软工2602班' },
    ];

    const preview = await previewRosterImport(db, 'usr_teacher', conflictRows);
    expect(preview.canCommit).toBe(false);
    expect(preview.summary.conflictCount).toBe(1);
    expect(preview.conflicts[0].studentNo).toBe('20260201');
    expect(preview.conflicts[0].existingName).toBe('王小明');

    await expect(commitRosterImport(db, 'usr_teacher', conflictRows)).rejects.toThrowError(
      /冲突/
    );

    // 确保未写入任何脏数据（软工2602班与赵正常均未落库）
    expect(tables.get('users')?.size).toBe(userCountBefore);
    expect(tables.get('organizations')?.size).toBe(orgCountBefore);
  });
});

describe('svc-core 小程序一次认领与管理员解绑', () => {
  it('学生输入学号+姓名一次认领后自动可见全部组织与课程，再次静默登录直接命中', async () => {
    const { db } = createInMemoryCoreDb();
    await seedActors(db);

    const orgA = await createOrganization(db, 'usr_teacher', {
      name: '网安2601班',
      category: '教学班级',
    });
    const course = await createCourse(db, 'usr_teacher', {
      name: '密码学基础',
      semester: '2026-2027-1',
      orgIds: [orgA.id],
    });

    await commitRosterImport(db, 'usr_teacher', [
      { studentNo: '20260301', name: '周同学', orgName: '网安2601班' },
      { studentNo: '20260301', name: '周同学', orgName: '网络安全社' },
    ]);

    // 另一门课绑定网络安全社
    const rosterOrgs = [...(await db.collection('organizations').where({ name: '网络安全社' }).limit(1).get()).data] as Array<{ id: string }>;
    const course2 = await createCourse(db, 'usr_teacher', {
      name: 'CTF 实训',
      semester: '2026-2027-1',
    });
    await bindCourseOrg(db, 'usr_teacher', { courseId: course2.id, orgId: rosterOrgs[0].id });

    // 小程序静默登录产生临时微信账号
    const loginRes = await silentLogin(db, {
      unionId: 'union-zhou-1',
      miniProgramOpenId: 'mp-zhou-1',
    });

    // 姓名错误被拒绝
    await expect(
      claimStudentIdentity(db, loginRes.user.id, {
        studentNo: '20260301',
        name: '周假名',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 正确学号+姓名一次认领成功
    const claimed = await claimStudentIdentity(db, loginRes.user.id, {
      studentNo: '20260301',
      name: '周同学',
    });

    expect(claimed.user.studentNo).toBe('20260301');
    expect(claimed.user.unionId).toBe('union-zhou-1');
    expect(claimed.organizations.map((o) => o.name).sort()).toEqual(['网安2601班', '网络安全社'].sort());
    expect(claimed.courses.map((c) => c.id).sort()).toEqual([course.id, course2.id].sort());

    // 再次静默登录直接命中认领后的档案
    const nextLogin = await silentLogin(db, {
      unionId: 'union-zhou-1',
      miniProgramOpenId: 'mp-zhou-1',
    });
    expect(nextLogin.isNewUser).toBe(false);
    expect(nextLogin.user.id).toBe(claimed.user.id);
    expect(nextLogin.user.studentNo).toBe('20260301');
  });

  it('管理员可对误认领账号执行解绑（必填原因+审计日志），解绑后可重新认领', async () => {
    const { db, tables } = createInMemoryCoreDb();
    await seedActors(db);

    await commitRosterImport(db, 'usr_teacher', [
      { studentNo: '20260401', name: '吴同学', orgName: '数媒2601班' },
    ]);

    const wrongLogin = await silentLogin(db, {
      unionId: 'union-wrong-person',
      miniProgramOpenId: 'mp-wrong',
    });
    const claimed = await claimStudentIdentity(db, wrongLogin.user.id, {
      studentNo: '20260401',
      name: '吴同学',
    });

    // 教师无权解绑
    await expect(
      unbindStudentIdentity(db, 'usr_teacher', {
        userId: claimed.user.id,
        reason: '误认领',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 空原因不允许解绑
    await expect(
      unbindStudentIdentity(db, 'usr_admin', {
        userId: claimed.user.id,
        reason: '   ',
      })
    ).rejects.toThrowError(/reason/i);

    // 管理员执行解绑
    const unbound = await unbindStudentIdentity(db, 'usr_admin', {
      userId: claimed.user.id,
      reason: '学生本人反馈被室友误认领，核实学号证件后解绑',
    });
    expect(unbound.user.unionId).toBeUndefined();
    expect(unbound.user.miniProgramOpenId).toBeUndefined();
    expect(unbound.user.studentNo).toBe('20260401');

    const logs = [...(tables.get('auditLogs')?.values() ?? [])] as unknown as AuditLog[];
    const unbindLog = logs.find((l) => l.action === 'user.identity.unbind');
    expect(unbindLog?.reason).toContain('室友误认领');

    // Web 端名册学生列表显示未认领
    const students = await listRosterStudents(db, 'usr_admin');
    expect(students[0].isClaimed).toBe(false);

    // 本人微信重新认领成功
    const realLogin = await silentLogin(db, {
      unionId: 'union-real-wu',
      miniProgramOpenId: 'mp-real-wu',
    });
    const reClaimed = await claimStudentIdentity(db, realLogin.user.id, {
      studentNo: '20260401',
      name: '吴同学',
    });
    expect(reClaimed.user.unionId).toBe('union-real-wu');

    const scope = await getMyOrganizationsAndCourses(db, reClaimed.user.id);
    expect(scope.organizations.map((o) => o.name)).toEqual(['数媒2601班']);
  });
});
