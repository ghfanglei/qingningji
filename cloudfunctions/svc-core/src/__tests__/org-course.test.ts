import { describe, expect, it } from 'vitest';
import {
  PermissionDeniedError,
  signInternalAuth,
  type AuditLog,
  type OrgMember,
  type PermissionGrant,
  type User,
} from '@qingning/shared';
import type { CoreDatabase } from '../db';
import { createSvcCoreHandler } from '../index';
import {
  createOrganization,
  listOrgCreationRequests,
  listOrganizations,
  reviewOrgCreationRequest,
  submitOrgCreationRequest,
  updateOrganization,
} from '../org-service';
import {
  archiveCourse,
  bindCourseOrg,
  createCourse,
  listCourses,
  unbindCourseOrg,
  updateCourse,
} from '../course-service';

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

async function seedUsers(db: CoreDatabase) {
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
      id: 'usr_teacher_a',
      name: '张老师',
      baseRole: 'teacher',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'usr_teacher_b',
      name: '李老师',
      baseRole: 'teacher',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'usr_student_1',
      name: '王同学',
      studentNo: '20260001',
      baseRole: 'student',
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

describe('svc-core 组织管理与社团审批', () => {
  it('教师和系统管理员可直接创建自定义组织并记录审计日志，学生直接创建被拒绝(403)', async () => {
    const { db, tables } = createInMemoryCoreDb();
    await seedUsers(db);

    const org = await createOrganization(db, 'usr_teacher_a', {
      name: '计科2601班',
      category: '教学班级',
      qqGroupId: '1008611',
      description: '2026级计算机科学与技术1班',
    });

    expect(org.name).toBe('计科2601班');
    expect(org.category).toBe('教学班级');
    expect(org.qqGroupId).toBe('1008611');
    expect(org.status).toBe('active');

    await expect(
      createOrganization(db, 'usr_student_1', {
        name: '未授权组织',
        category: '社团',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    const logs = [...(tables.get('auditLogs')?.values() ?? [])] as unknown as AuditLog[];
    expect(logs.some((log) => log.action === 'org.create' && log.scopeId === org.id)).toBe(true);
  });

  it('创建者更新组织信息（含 qqGroupId）并写入前后值快照审计日志', async () => {
    const { db, tables } = createInMemoryCoreDb();
    await seedUsers(db);

    const org = await createOrganization(db, 'usr_teacher_a', {
      name: 'AI 兴趣小组',
      category: '兴趣社团',
    });

    const updated = await updateOrganization(db, 'usr_teacher_a', {
      orgId: org.id,
      qqGroupId: '99887766',
      description: '每周三晚交流',
    });

    expect(updated.qqGroupId).toBe('99887766');
    expect(updated.description).toBe('每周三晚交流');

    const logs = [...(tables.get('auditLogs')?.values() ?? [])] as unknown as AuditLog[];
    const updateLog = logs.find((log) => log.action === 'org.update' && log.scopeId === org.id);
    expect(updateLog).toBeDefined();
    expect((updateLog?.before as { qqGroupId?: string })?.qqGroupId).toBeUndefined();
    expect((updateLog?.after as { qqGroupId?: string })?.qqGroupId).toBe('99887766');
  });

  it('学生提交社团创建申请 -> 系统管理员审批通过后自动建组并设为初始负责人', async () => {
    const { db, tables } = createInMemoryCoreDb();
    await seedUsers(db);

    const req = await submitOrgCreationRequest(db, 'usr_student_1', {
      orgName: '青柠开源社',
      category: '学生社团',
      reason: '组织校内开源技术分享与黑客松',
    });
    expect(req.status).toBe('pending');

    // 教师或学生无权审批平台社团申请
    await expect(
      reviewOrgCreationRequest(db, 'usr_teacher_a', {
        requestId: req.id,
        decision: 'approved',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 系统管理员审批通过
    const reviewed = await reviewOrgCreationRequest(db, 'usr_admin', {
      requestId: req.id,
      decision: 'approved',
      reviewRemark: '同意成立',
    });

    expect(reviewed.request.status).toBe('approved');
    expect(reviewed.organization).toBeDefined();
    expect(reviewed.organization?.name).toBe('青柠开源社');
    expect(reviewed.leaderMember?.userId).toBe('usr_student_1');
    expect(reviewed.leaderMember?.roleLabel).toBe('负责人');

    // 校验成员表与权限表已自动写入
    const members = [...(tables.get('orgMembers')?.values() ?? [])] as unknown as OrgMember[];
    expect(
      members.some(
        (m) => m.orgId === reviewed.organization?.id && m.userId === 'usr_student_1' && m.roleLabel === '负责人'
      )
    ).toBe(true);

    const grants = [...(tables.get('permissionGrants')?.values() ?? [])] as unknown as PermissionGrant[];
    expect(
      grants.some(
        (g) =>
          g.userId === 'usr_student_1' &&
          g.scopeType === 'organization' &&
          g.scopeId === reviewed.organization?.id
      )
    ).toBe(true);

    // 禁止重复审批
    await expect(
      reviewOrgCreationRequest(db, 'usr_admin', {
        requestId: req.id,
        decision: 'rejected',
      })
    ).rejects.toThrowError(/already been reviewed/i);

    const orgs = await listOrganizations(db, 'usr_student_1');
    expect(orgs.some((o) => o.id === reviewed.organization?.id)).toBe(true);
  });

  it('系统管理员可驳回社团申请且不创建组织，申请列表按角色隔离', async () => {
    const { db } = createInMemoryCoreDb();
    await seedUsers(db);

    const req = await submitOrgCreationRequest(db, 'usr_student_1', {
      orgName: '摸鱼协会',
      category: '学生社团',
      reason: '测试驳回',
    });

    const teacherVisible = await listOrgCreationRequests(db, 'usr_teacher_a');
    expect(teacherVisible).toHaveLength(0);

    const adminVisible = await listOrgCreationRequests(db, 'usr_admin');
    expect(adminVisible).toHaveLength(1);

    const res = await reviewOrgCreationRequest(db, 'usr_admin', {
      requestId: req.id,
      decision: 'rejected',
      reviewRemark: '社团名称不规范',
    });

    expect(res.request.status).toBe('rejected');
    expect(res.organization).toBeUndefined();
    const orgs = await listOrganizations(db, 'usr_admin');
    expect(orgs).toHaveLength(0);
  });
});

describe('svc-core 多课程管理、N:N 组织绑定与归档锁定', () => {
  it('教师按学期创建多门课程，并与多个自定义组织建立/解除 N:N 绑定', async () => {
    const { db } = createInMemoryCoreDb();
    await seedUsers(db);

    const org1 = await createOrganization(db, 'usr_teacher_a', {
      name: '软件工程2601',
      category: '教学班级',
    });
    const org2 = await createOrganization(db, 'usr_teacher_a', {
      name: '软件工程2602',
      category: '教学班级',
    });

    const course1 = await createCourse(db, 'usr_teacher_a', {
      name: 'Web 前端工程实践',
      semester: '2026-2027-1',
      orgIds: [org1.id],
    });
    const course2 = await createCourse(db, 'usr_teacher_a', {
      name: 'TypeScript 程序设计',
      semester: '2026-2027-1',
    });

    // N:N 绑定：course1 绑定 org2，course2 绑定 org1 & org2
    await bindCourseOrg(db, 'usr_teacher_a', { courseId: course1.id, orgId: org2.id });
    // 幂等重复绑定不报错不重复
    await bindCourseOrg(db, 'usr_teacher_a', { courseId: course1.id, orgId: org2.id });
    await bindCourseOrg(db, 'usr_teacher_a', { courseId: course2.id, orgId: org1.id });
    await bindCourseOrg(db, 'usr_teacher_a', { courseId: course2.id, orgId: org2.id });

    let courses = await listCourses(db, 'usr_teacher_a');
    expect(courses).toHaveLength(2);
    const listed1 = courses.find((c) => c.id === course1.id);
    expect(listed1?.boundOrgs.map((o) => o.id).sort()).toEqual([org1.id, org2.id].sort());

    // 解绑 org1
    const unbindRes = await unbindCourseOrg(db, 'usr_teacher_a', {
      courseId: course1.id,
      orgId: org1.id,
    });
    expect(unbindRes.removed).toBe(true);

    courses = await listCourses(db, 'usr_teacher_a');
    const updatedListed1 = courses.find((c) => c.id === course1.id);
    expect(updatedListed1?.boundOrgs.map((o) => o.id)).toEqual([org2.id]);
  });

  it('课程一键结课归档后锁定只读，任何修改/绑定/解绑/重复归档返回 403', async () => {
    const { db } = createInMemoryCoreDb();
    await seedUsers(db);

    const org = await createOrganization(db, 'usr_teacher_a', {
      name: '计科实验班',
      category: '教学班级',
    });
    const course = await createCourse(db, 'usr_teacher_a', {
      name: '数据结构',
      semester: '2026-2027-1',
      orgIds: [org.id],
    });

    const archived = await archiveCourse(db, 'usr_teacher_a', {
      courseId: course.id,
      reason: '学期结束正常结课',
    });
    expect(archived.status).toBe('archived');

    await expect(
      updateCourse(db, 'usr_teacher_a', { courseId: course.id, name: '新名称' })
    ).rejects.toThrowError(PermissionDeniedError);

    await expect(
      bindCourseOrg(db, 'usr_teacher_a', { courseId: course.id, orgId: org.id })
    ).rejects.toThrowError(PermissionDeniedError);

    await expect(
      unbindCourseOrg(db, 'usr_teacher_a', { courseId: course.id, orgId: org.id })
    ).rejects.toThrowError(PermissionDeniedError);

    await expect(
      archiveCourse(db, 'usr_teacher_a', { courseId: course.id })
    ).rejects.toThrowError(PermissionDeniedError);
  });

  it('跨教师隔离：其他教师与学生不可创建或修改他人课程', async () => {
    const { db } = createInMemoryCoreDb();
    await seedUsers(db);

    await expect(
      createCourse(db, 'usr_student_1', {
        name: '非法课程',
        semester: '2026-2027-1',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    const course = await createCourse(db, 'usr_teacher_a', {
      name: '操作系统',
      semester: '2026-2027-1',
    });

    await expect(
      updateCourse(db, 'usr_teacher_b', { courseId: course.id, name: '被篡改' })
    ).rejects.toThrowError(PermissionDeniedError);

    await expect(
      archiveCourse(db, 'usr_teacher_b', { courseId: course.id })
    ).rejects.toThrowError(PermissionDeniedError);
  });

  it('svc-core 路由分发 core.org.* / core.orgRequest.* / core.course.* 正常', async () => {
    const { db } = createInMemoryCoreDb();
    await seedUsers(db);
    const handler = createSvcCoreHandler(db);
    const secret = 'vitest-internal-secret';

    const orgRes = (await handler(
      {
        action: 'core.org.create',
        _internalAuth: signInternalAuth('core.org.create', 'usr_teacher_a', { secret }),
        payload: { name: '网关测试班', category: '教学班级' },
      },
      { internalAuthSecret: secret }
    )) as { ok: boolean; data: { id: string } };
    expect(orgRes.ok).toBe(true);

    const courseRes = (await handler(
      {
        action: 'core.course.create',
        _internalAuth: signInternalAuth('core.course.create', 'usr_teacher_a', { secret }),
        payload: {
          name: '网关测试课',
          semester: '2026-2027-1',
          orgIds: [orgRes.data.id],
        },
      },
      { internalAuthSecret: secret }
    )) as { ok: boolean; data: { id: string } };
    expect(courseRes.ok).toBe(true);

    const listRes = (await handler(
      {
        action: 'core.course.list',
        _internalAuth: signInternalAuth('core.course.list', 'usr_teacher_a', { secret }),
      },
      { internalAuthSecret: secret }
    )) as { ok: boolean; data: Array<{ id: string; boundOrgs: Array<{ id: string }> }> };
    expect(listRes.ok).toBe(true);
    expect(listRes.data[0].boundOrgs[0].id).toBe(orgRes.data.id);
  });
});
