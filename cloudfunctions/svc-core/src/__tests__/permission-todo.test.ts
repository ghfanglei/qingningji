import { describe, expect, it } from 'vitest';
import {
  PERMISSION_CODES,
  PermissionDeniedError,
  requirePermission,
  type AuditLog,
  type User,
} from '@qingning/shared';
import { createCourse, archiveCourse } from '../course-service';
import type { CoreDatabase } from '../db';
import { createOrganization } from '../org-service';
import { loadPermissionContext } from '../permission-context';
import {
  grantMemberPermissions,
  listScopeMembersWithGrants,
  revokePermissionGrant,
} from '../permission-service';
import { commitRosterImport } from '../roster-service';
import { getStudentDailyTodos } from '../todo-service';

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
      id: 'usr_teacher',
      name: '刘老师',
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

describe('svc-core 组合权限生效、过期、回收与防越权转授', () => {
  it('教师授予学生组合权限在有效期内生效，过期后失效，一键回收后立即失效并记审计日志', async () => {
    const { db, tables } = createInMemoryCoreDb();
    await seedActors(db);

    let fakeNow = 1_700_000_000_000;
    const org = await createOrganization(
      db,
      'usr_teacher',
      { name: '软件2601班', category: '教学班级' },
      () => fakeNow
    );
    const course = await createCourse(
      db,
      'usr_teacher',
      { name: '软件工程导论', semester: '2026-2027-1', orgIds: [org.id] },
      () => fakeNow
    );
    const imported = await commitRosterImport(
      db,
      'usr_teacher',
      [{ studentNo: '20260501', name: '孙班长', orgName: '软件2601班' }],
      () => fakeNow
    );
    const studentId = imported.createdUserIds[0];

    // 授予考勤委员组合权限，有效期 1 小时
    const expiresAt = fakeNow + 3_600_000;
    const grant = await grantMemberPermissions(
      db,
      'usr_teacher',
      {
        userId: studentId,
        scopeType: 'course',
        scopeId: course.id,
        permissions: [
          PERMISSION_CODES.CHECKIN_SESSION_CREATE,
          PERMISSION_CODES.CHECKIN_LEAVE_REVIEW,
        ],
        expiresAt,
        reason: '任命为本学期考勤委员',
      },
      () => fakeNow
    );

    // 有效期内校验通过
    const ctxValid = await loadPermissionContext(db, studentId, {
      courseTeacherId: course.teacherId,
      courseStatus: course.status,
      now: fakeNow + 1000,
    });
    expect(() =>
      requirePermission(ctxValid, {
        permission: PERMISSION_CODES.CHECKIN_SESSION_CREATE,
        scopeType: 'course',
        scopeId: course.id,
      })
    ).not.toThrow();

    // 过期后立即失效
    const ctxExpired = await loadPermissionContext(db, studentId, {
      courseTeacherId: course.teacherId,
      courseStatus: course.status,
      now: expiresAt + 1,
    });
    expect(() =>
      requirePermission(ctxExpired, {
        permission: PERMISSION_CODES.CHECKIN_SESSION_CREATE,
        scopeType: 'course',
        scopeId: course.id,
      })
    ).toThrowError(PermissionDeniedError);

    // 未过期前执行一键回收 -> 立即失效
    await revokePermissionGrant(
      db,
      'usr_teacher',
      { grantId: grant.id, reason: '换届回收权限' },
      () => fakeNow + 2000
    );
    const ctxRevoked = await loadPermissionContext(db, studentId, {
      courseTeacherId: course.teacherId,
      courseStatus: course.status,
      now: fakeNow + 3000,
    });
    expect(() =>
      requirePermission(ctxRevoked, {
        permission: PERMISSION_CODES.CHECKIN_SESSION_CREATE,
        scopeType: 'course',
        scopeId: course.id,
      })
    ).toThrowError(PermissionDeniedError);

    const members = await listScopeMembersWithGrants(db, 'usr_teacher', {
      scopeType: 'course',
      scopeId: course.id,
    });
    const studentMember = members.find((m) => m.userId === studentId);
    expect(studentMember?.grants[0].revokedAt).toBe(fakeNow + 2000);

    const logs = [...(tables.get('auditLogs')?.values() ?? [])] as unknown as AuditLog[];
    expect(logs.some((l) => l.action === 'permission.grant' && l.targetId === studentId)).toBe(true);
    expect(logs.some((l) => l.action === 'permission.revoke' && l.targetId === studentId)).toBe(true);
  });

  it('防越权转授与归档课程锁定：不可授予超出自身范围的权限，归档课程禁止授/收权限', async () => {
    const { db } = createInMemoryCoreDb();
    await seedActors(db);

    const org = await createOrganization(db, 'usr_teacher', {
      name: '计科2602班',
      category: '教学班级',
    });
    const course = await createCourse(db, 'usr_teacher', {
      name: '编译原理',
      semester: '2026-2027-1',
      orgIds: [org.id],
    });
    const imported = await commitRosterImport(db, 'usr_teacher', [
      { studentNo: '20260601', name: '钱同学', orgName: '计科2602班' },
      { studentNo: '20260602', name: '孙同学', orgName: '计科2602班' },
    ]);
    const [studentA, studentB] = imported.createdUserIds;

    // 教师无权授予平台管理员权限
    await expect(
      grantMemberPermissions(db, 'usr_teacher', {
        userId: studentA,
        scopeType: 'course',
        scopeId: course.id,
        permissions: [PERMISSION_CODES.PLATFORM_ADMIN_MANAGE],
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 教师授予 studentA 组织转授与只读权限，studentA 不可越权转授 org:update
    await grantMemberPermissions(db, 'usr_teacher', {
      userId: studentA,
      scopeType: 'organization',
      scopeId: org.id,
      permissions: [PERMISSION_CODES.ORG_PERMISSION_GRANT, PERMISSION_CODES.ORG_READ],
    });

    await expect(
      grantMemberPermissions(db, studentA, {
        userId: studentB,
        scopeType: 'organization',
        scopeId: org.id,
        permissions: [PERMISSION_CODES.ORG_UPDATE],
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 归档课程禁止再授权限
    await archiveCourse(db, 'usr_teacher', { courseId: course.id });
    await expect(
      grantMemberPermissions(db, 'usr_teacher', {
        userId: studentA,
        scopeType: 'course',
        scopeId: course.id,
        permissions: [PERMISSION_CODES.TASK_READ],
      })
    ).rejects.toThrowError(PermissionDeniedError);
  });
});

describe('svc-core 小程序今日待办数据隔离', () => {
  it('学生仅能看到自己所属组织与课程的待办考勤与任务，严格隔离他人数据', async () => {
    const { db } = createInMemoryCoreDb();
    await seedActors(db);

    const orgA = await createOrganization(db, 'usr_teacher', { name: '一班', category: '教学班级' });
    const orgB = await createOrganization(db, 'usr_teacher', { name: '二班', category: '教学班级' });

    const courseA = await createCourse(db, 'usr_teacher', {
      name: '一班课程',
      semester: '2026-2027-1',
      orgIds: [orgA.id],
    });
    const courseB = await createCourse(db, 'usr_teacher', {
      name: '二班课程',
      semester: '2026-2027-1',
      orgIds: [orgB.id],
    });

    const imported = await commitRosterImport(db, 'usr_teacher', [
      { studentNo: '20260701', name: '甲同学', orgName: '一班' },
      { studentNo: '20260702', name: '乙同学', orgName: '二班' },
    ]);
    const [studentA] = imported.createdUserIds;

    // 写入考勤与任务测试数据
    await db.collection('checkinSessions').doc('chk_a').set({
      data: { id: 'chk_a', courseId: courseA.id, title: '一班早读考勤', status: 'active' },
    });
    await db.collection('checkinSessions').doc('chk_b').set({
      data: { id: 'chk_b', courseId: courseB.id, title: '二班早读考勤', status: 'active' },
    });
    await db.collection('tasks').doc('tsk_a').set({
      data: {
        id: 'tsk_a',
        courseId: courseA.id,
        category: 'homework',
        title: '一班第一次作业',
        description: '',
        status: 'active',
        createdAt: 1,
      },
    });
    await db.collection('tasks').doc('tsk_b').set({
      data: {
        id: 'tsk_b',
        courseId: courseB.id,
        category: 'training',
        title: '二班实训',
        description: '',
        status: 'active',
        createdAt: 1,
      },
    });

    const todosA = await getStudentDailyTodos(db, studentA);
    expect(todosA.organizations.map((o) => o.id)).toEqual([orgA.id]);
    expect(todosA.courses.map((c) => c.id)).toEqual([courseA.id]);
    expect(todosA.pendingCheckins.map((c) => c.id)).toEqual(['chk_a']);
    expect(todosA.pendingTasks.map((t) => t.id)).toEqual(['tsk_a']);
  });
});
