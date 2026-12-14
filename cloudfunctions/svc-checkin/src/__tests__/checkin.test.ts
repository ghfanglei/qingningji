import { describe, expect, it } from 'vitest';
import {
  PERMISSION_CODES,
  PermissionDeniedError,
  type AuditLog,
  type Course,
  type Organization,
  type OrgMember,
  type PermissionGrant,
  type User,
} from '@qingning/shared';
import type { CheckinDatabase } from '../db';
import {
  disableCheckinDevice,
  registerCheckinDevice,
  reviewCheckinDevice,
  updateCheckinDevice,
} from '../device-service';
import { reviewLeaveRequest, submitLeaveRequest } from '../leave-service';
import { manualSupplementCheckin, submitBeaconCheckin } from '../record-service';
import { createCheckinSession, getCheckinSessionDetail } from '../session-service';

function createInMemoryCheckinDb(): {
  db: CheckinDatabase;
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

  const db: CheckinDatabase = {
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
    runTransaction<T>(work: (tx: CheckinDatabase) => Promise<T>): Promise<T> {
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

async function seedBaseFixtures(db: CheckinDatabase) {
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
      name: '王老师',
      baseRole: 'teacher',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'usr_stu_1',
      name: '学生甲（考勤委员）',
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
      id: 'usr_stu_3',
      name: '学生丙',
      studentNo: '2026003',
      baseRole: 'student',
      status: 'active',
      createdAt: now,
      updatedAt: now,
    },
    {
      id: 'usr_outsider',
      name: '外班学生',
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
    name: '计科2601班',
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
    name: '计算机网络',
    semester: '2026-2027-1',
    status: 'active',
    createdAt: now,
    updatedAt: now,
  };
  await db.collection('courses').doc(course.id).set({ data: course as unknown as Record<string, unknown> });

  await db.collection('courseOrgs').doc('crs_1__org_1').set({
    data: { id: 'crs_1__org_1', courseId: 'crs_1', orgId: 'org_1', boundBy: 'usr_teacher', createdAt: now },
  });

  for (const uid of ['usr_stu_1', 'usr_stu_2', 'usr_stu_3']) {
    const m: OrgMember = {
      id: `org_1__${uid}`,
      orgId: 'org_1',
      userId: uid,
      roleLabel: '成员',
      joinedAt: now,
    };
    await db.collection('orgMembers').doc(m.id).set({ data: m as unknown as Record<string, unknown> });
  }

  // 授予学生甲考勤委员（请假审批）权限
  const grant: PermissionGrant = {
    id: 'grant_leave_stu1',
    userId: 'usr_stu_1',
    scopeType: 'course',
    scopeId: 'crs_1',
    permissions: [PERMISSION_CODES.CHECKIN_LEAVE_REVIEW],
    grantedBy: 'usr_teacher',
    expiresAt: null,
    revokedAt: null,
    createdAt: now,
    updatedAt: now,
  };
  await db.collection('permissionGrants').doc(grant.id).set({ data: grant as unknown as Record<string, unknown> });
}

describe('svc-checkin iBeacon 设备审核与生命周期', () => {
  it('普通教师登记为 pending 不可用于发布考勤，审核通过后可用；修改核心参数重置为 pending，停用后不可用', async () => {
    const { db } = createInMemoryCheckinDb();
    await seedBaseFixtures(db);

    const dev = await registerCheckinDevice(db, 'usr_teacher', {
      name: '一教 302 随身信标',
      uuid: 'fda50693-a4e2-4fb1-afcf-c6eb07647825',
      major: 1001,
      minor: 2001,
    });
    expect(dev.status).toBe('pending');
    expect(dev.uuid).toBe('FDA50693-A4E2-4FB1-AFCF-C6EB07647825');

    // pending 状态不可发考勤
    await expect(
      createCheckinSession(db, 'usr_teacher', {
        title: '第1次点名',
        location: '一教 302',
        courseId: 'crs_1',
        deviceId: dev.id,
        startAt: 1000,
        onTimeDeadline: 2000,
        endAt: 3000,
      })
    ).rejects.toThrowError(/not available/i);

    // 管理员审核通过
    const approved = await reviewCheckinDevice(db, 'usr_admin', {
      deviceId: dev.id,
      decision: 'approved',
    });
    expect(approved.status).toBe('approved');

    // 修改核心广播参数 major -> 重置为 pending 复审
    const modified = await updateCheckinDevice(db, 'usr_teacher', {
      deviceId: dev.id,
      major: 1002,
    });
    expect(modified.status).toBe('pending');

    // 再次审核通过后停用 -> 停用后不可用于新考勤
    await reviewCheckinDevice(db, 'usr_admin', { deviceId: dev.id, decision: 'approved' });
    const disabled = await disableCheckinDevice(db, 'usr_teacher', {
      deviceId: dev.id,
      reason: '电池耗尽',
    });
    expect(disabled.status).toBe('disabled');

    await expect(
      createCheckinSession(db, 'usr_teacher', {
        title: '第2次点名',
        location: '一教 302',
        orgIds: ['org_1'],
        deviceId: dev.id,
        startAt: 1000,
        onTimeDeadline: 2000,
        endAt: 3000,
      })
    ).rejects.toThrowError(/disabled/i);
  });
});

describe('svc-checkin 快照不可篡改、时序判定与 80 并发幂等防重', () => {
  it('发布瞬间冻结 participantSnapshot；严格校验时间窗、信标参数与 80 次并发防重', async () => {
    const { db, tables } = createInMemoryCheckinDb();
    await seedBaseFixtures(db);

    const dev = await registerCheckinDevice(db, 'usr_admin', {
      name: '信标 A',
      uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825',
      major: 10,
      minor: 20,
    });

    const startAt = 1_700_000_100_000;
    const onTimeDeadline = 1_700_000_400_000;
    const endAt = 1_700_000_700_000;

    // 支持纯自定义组织发布
    const session = await createCheckinSession(db, 'usr_teacher', {
      title: '早自习考勤',
      location: '实训楼 101',
      orgIds: ['org_1'],
      deviceId: dev.id,
      startAt,
      onTimeDeadline,
      endAt,
    });

    expect(session.participantSnapshot).toEqual(['usr_stu_1', 'usr_stu_2', 'usr_stu_3']);

    // 发布后把外班学生加入 org_1，也不得进入已冻结的历史快照
    await db.collection('orgMembers').doc('org_1__usr_outsider').set({
      data: { id: 'org_1__usr_outsider', orgId: 'org_1', userId: 'usr_outsider', joinedAt: startAt },
    });

    await expect(
      submitBeaconCheckin(
        db,
        'usr_outsider',
        {
          sessionId: session.id,
          uuid: dev.uuid,
          major: 10,
          minor: 20,
        },
        () => startAt + 1000
      )
    ).rejects.toThrowError(PermissionDeniedError);

    // 1. 早于开始时间被拒
    await expect(
      submitBeaconCheckin(
        db,
        'usr_stu_1',
        { sessionId: session.id, uuid: dev.uuid, major: 10, minor: 20 },
        () => startAt - 1
      )
    ).rejects.toThrowError(/not started/i);

    // 2. 模拟 80 次并发重复请求打卡（同一学生）-> 仅写入 1 条 on_time 记录
    const concurrentResults = await Promise.all(
      Array.from({ length: 80 }, () =>
        submitBeaconCheckin(
          db,
          'usr_stu_1',
          { sessionId: session.id, uuid: dev.uuid, major: 10, minor: 20 },
          () => startAt + 5000
        )
      )
    );

    const createdCount = concurrentResults.filter((r) => !r.alreadyCheckedIn).length;
    expect(createdCount).toBe(1);
    expect(concurrentResults[0].record.status).toBe('on_time');
    expect(tables.get('checkinRecords')?.size).toBe(1);

    // 3. 准时截止后、最终截止前打卡 -> 判定 late
    const lateRes = await submitBeaconCheckin(
      db,
      'usr_stu_2',
      { sessionId: session.id, uuid: dev.uuid, major: 10, minor: 20 },
      () => onTimeDeadline + 10_000
    );
    expect(lateRes.record.status).toBe('late');

    // 4. 超过最终截止时间被拒
    await expect(
      submitBeaconCheckin(
        db,
        'usr_stu_3',
        { sessionId: session.id, uuid: dev.uuid, major: 10, minor: 20 },
        () => endAt + 1
      )
    ).rejects.toThrowError(/ended/i);
  });
});

describe('svc-checkin 请假防自审、应急人工补签与未到名单动态计算', () => {
  it('班干部不可自审本人请假(403)，可审批他人请假；应急人工补签写审计日志；未到名单准确扣除已签到与已准假', async () => {
    const { db, tables } = createInMemoryCheckinDb();
    await seedBaseFixtures(db);

    const dev = await registerCheckinDevice(db, 'usr_admin', {
      name: '信标 B',
      uuid: 'FDA50693-A4E2-4FB1-AFCF-C6EB07647825',
      major: 1,
      minor: 2,
    });

    const startAt = 1_700_000_100_000;
    const session = await createCheckinSession(db, 'usr_teacher', {
      title: '计网第 3 讲',
      location: '二教 205',
      courseId: 'crs_1',
      deviceId: dev.id,
      startAt,
      onTimeDeadline: startAt + 300_000,
      endAt: startAt + 600_000,
    });

    // 学生甲（获授权考勤委员）提交请假并尝试自审 -> 403 SELF_REVIEW_FORBIDDEN
    const leaveSelf = await submitLeaveRequest(db, 'usr_stu_1', {
      sessionId: session.id,
      reason: '参加校队比赛',
      proofFileIds: ['file_proof_1'],
    });
    await expect(
      reviewLeaveRequest(db, 'usr_stu_1', {
        leaveRequestId: leaveSelf.id,
        decision: 'approved',
      })
    ).rejects.toThrowError(PermissionDeniedError);

    // 学生甲审批学生乙的请假 -> 允许通过
    const leaveStu2 = await submitLeaveRequest(db, 'usr_stu_2', {
      sessionId: session.id,
      reason: '医院就诊',
    });
    const approvedLeave2 = await reviewLeaveRequest(db, 'usr_stu_1', {
      leaveRequestId: leaveStu2.id,
      decision: 'approved',
      reviewRemark: '核实病假条通过',
    });
    expect(approvedLeave2.status).toBe('approved');

    // 教师现场为学生丙执行应急人工补签（必填原因 + 审计日志）
    const supplemented = await manualSupplementCheckin(db, 'usr_teacher', {
      sessionId: session.id,
      targetUserId: 'usr_stu_3',
      status: 'on_time',
      reason: '现场学生手机蓝牙故障，教师核验本人到场后补签',
    });
    expect(supplemented.source).toBe('manual_supplement');
    expect(supplemented.status).toBe('on_time');

    const logs = [...(tables.get('auditLogs')?.values() ?? [])] as unknown as AuditLog[];
    expect(
      logs.some(
        (l) =>
          l.action === 'checkin.record.manual_supplement' &&
          l.targetId === 'usr_stu_3' &&
          l.reason?.includes('蓝牙故障')
      )
    ).toBe(true);

    // 动态计算未到名单：总 3 人 - 已签到(学生丙) - 已准假(学生乙) = 未到(学生甲)
    const detail = await getCheckinSessionDetail(db, 'usr_teacher', session.id);
    expect(detail.counts).toEqual({
      totalParticipants: 3,
      onTimeCount: 1,
      lateCount: 0,
      leaveCount: 1,
      absentCount: 1,
    });
    expect(detail.absentUserIds).toEqual(['usr_stu_1']);
  });
});
