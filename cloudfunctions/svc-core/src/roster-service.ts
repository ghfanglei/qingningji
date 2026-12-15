import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  PERMISSION_CODES,
  PermissionDeniedError,
  requirePermission,
  writeAuditLog,
  type Course,
  type CourseOrg,
  type Organization,
  type OrgMember,
  type User,
} from '@qingning/shared';
import type { CoreDatabase } from './db';
import { deriveInitialStudentPassword, hashPassword } from './password';
import { loadPermissionContext, requireActiveUser } from './permission-context';

export interface RosterImportRowInput {
  studentNo: string;
  name: string;
  orgName: string;
  orgCategory?: string;
}

export type RosterPreviewAction = 'create_student' | 'merge_existing' | 'conflict';

export interface RosterPreviewRow {
  rowIndex: number;
  studentNo: string;
  name: string;
  orgName: string;
  orgCategory: string;
  action: RosterPreviewAction;
  conflictReason?: string;
  existingName?: string;
}

export interface RosterImportPreview {
  canCommit: boolean;
  summary: {
    totalRows: number;
    newStudentCount: number;
    mergeStudentCount: number;
    newOrgCount: number;
    conflictCount: number;
  };
  rows: RosterPreviewRow[];
  conflicts: RosterPreviewRow[];
  newOrgs: string[];
}

export interface RosterImportCommitResult {
  summary: RosterImportPreview['summary'];
  createdUserIds: string[];
  mergedUserIds: string[];
  createdOrgIds: string[];
  addedMemberCount: number;
}

export interface ClaimStudentIdentityInput {
  studentNo: string;
  name: string;
}

export interface UnbindStudentIdentityInput {
  userId: string;
  reason: string;
}

export interface RosterStudentItem {
  id: string;
  studentNo: string;
  name: string;
  isClaimed: boolean;
  unionIdPending: boolean;
  orgNames: string[];
  updatedAt: number;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function orgMemberDocId(orgId: string, userId: string): string {
  return `${orgId}__${userId}`;
}

/**
 * 预览名册导入：按学号全局索引，执行智能合并判定与姓名冲突 100% 标红拦截。
 */
export async function previewRosterImport(
  db: CoreDatabase,
  actorId: string,
  rawRows: RosterImportRowInput[],
  now: () => number = Date.now
): Promise<RosterImportPreview> {
  const ctx = await loadPermissionContext(db, actorId, { now: now() });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.ORG_CREATE,
    scopeType: 'platform',
    scopeId: 'platform',
    isWrite: true,
  });

  const [usersRes, orgsRes] = await Promise.all([
    db.collection('users').where({ baseRole: 'student' }).limit(5000).get(),
    db.collection('organizations').where({}).limit(1000).get(),
  ]);

  const studentByNo = new Map<string, User>();
  for (const user of usersRes.data as User[]) {
    if (user.studentNo) {
      studentByNo.set(user.studentNo.trim(), user);
    }
  }

  const orgByName = new Map<string, Organization>();
  for (const org of orgsRes.data as Organization[]) {
    orgByName.set(org.name.trim(), org);
  }

  const batchNameByStudentNo = new Map<string, string>();
  for (const raw of rawRows) {
    const studentNo = String(raw.studentNo ?? '').trim();
    const name = String(raw.name ?? '').trim();
    if (studentNo && name && !batchNameByStudentNo.has(studentNo)) {
      batchNameByStudentNo.set(studentNo, name);
    }
  }

  const rows: RosterPreviewRow[] = [];
  const conflicts: RosterPreviewRow[] = [];
  const newStudentNos = new Set<string>();
  const mergeStudentNos = new Set<string>();
  const newOrgsSet = new Set<string>();

  rawRows.forEach((raw, idx) => {
    const rowIndex = idx + 1;
    const studentNo = String(raw.studentNo ?? '').trim();
    const name = String(raw.name ?? '').trim();
    const orgName = String(raw.orgName ?? '').trim();
    const orgCategory = String(raw.orgCategory ?? '').trim() || '教学班级';

    if (!studentNo || !name || !orgName) {
      const conflictRow: RosterPreviewRow = {
        rowIndex,
        studentNo,
        name,
        orgName,
        orgCategory,
        action: 'conflict',
        conflictReason: '学号、姓名或班级/组织名不能为空',
      };
      rows.push(conflictRow);
      conflicts.push(conflictRow);
      return;
    }

    const firstBatchName = batchNameByStudentNo.get(studentNo);
    if (firstBatchName && firstBatchName !== name) {
      const conflictRow: RosterPreviewRow = {
        rowIndex,
        studentNo,
        name,
        orgName,
        orgCategory,
        action: 'conflict',
        existingName: firstBatchName,
        conflictReason: `导入文件内学号 ${studentNo} 存在姓名冲突（${firstBatchName} vs ${name}）`,
      };
      rows.push(conflictRow);
      conflicts.push(conflictRow);
      return;
    }

    const existing = studentByNo.get(studentNo);
    if (existing) {
      if (existing.name.trim() !== name) {
        const conflictRow: RosterPreviewRow = {
          rowIndex,
          studentNo,
          name,
          orgName,
          orgCategory,
          action: 'conflict',
          existingName: existing.name,
          conflictReason: `学号 ${studentNo} 已存在且系统姓名为「${existing.name}」，与导入姓名「${name}」不一致`,
        };
        rows.push(conflictRow);
        conflicts.push(conflictRow);
        return;
      }

      mergeStudentNos.add(studentNo);
      if (!orgByName.has(orgName)) {
        newOrgsSet.add(orgName);
      }
      rows.push({
        rowIndex,
        studentNo,
        name,
        orgName,
        orgCategory,
        action: 'merge_existing',
        existingName: existing.name,
      });
      return;
    }

    newStudentNos.add(studentNo);
    if (!orgByName.has(orgName)) {
      newOrgsSet.add(orgName);
    }
    rows.push({
      rowIndex,
      studentNo,
      name,
      orgName,
      orgCategory,
      action: 'create_student',
    });
  });

  const newOrgs = [...newOrgsSet];
  const summary = {
    totalRows: rawRows.length,
    newStudentCount: newStudentNos.size,
    mergeStudentCount: mergeStudentNos.size,
    newOrgCount: newOrgs.length,
    conflictCount: conflicts.length,
  };

  return {
    canCommit: conflicts.length === 0 && rows.length > 0,
    summary,
    rows,
    conflicts,
    newOrgs,
  };
}

/**
 * 提交名册导入：存在任何冲突行时 100% 拦截，禁止写入半截脏数据。
 */
export async function commitRosterImport(
  db: CoreDatabase,
  actorId: string,
  rawRows: RosterImportRowInput[],
  now: () => number = Date.now
): Promise<RosterImportCommitResult> {
  const preview = await previewRosterImport(db, actorId, rawRows, now);
  if (preview.conflicts.length > 0) {
    throw new Error(
      `名册存在 ${preview.conflicts.length} 条冲突异常行，已拦截提交（${preview.conflicts[0].conflictReason}）`
    );
  }
  if (preview.rows.length === 0) {
    throw new Error('名册为空，请先解析有效学生数据');
  }

  const ts = now();
  const [usersRes, orgsRes] = await Promise.all([
    db.collection('users').where({ baseRole: 'student' }).limit(5000).get(),
    db.collection('organizations').where({}).limit(1000).get(),
  ]);

  const studentByNo = new Map<string, User>();
  for (const user of usersRes.data as User[]) {
    if (user.studentNo) {
      studentByNo.set(user.studentNo.trim(), user);
    }
  }

  const orgByName = new Map<string, Organization>();
  for (const org of orgsRes.data as Organization[]) {
    orgByName.set(org.name.trim(), org);
  }

  const createdUserIds: string[] = [];
  const mergedUserIds = new Set<string>();
  const createdOrgIds: string[] = [];
  let addedMemberCount = 0;

  for (const row of preview.rows) {
    // 1. 获取或创建自定义组织
    let org = orgByName.get(row.orgName);
    if (!org) {
      const orgId = newId('org');
      org = {
        id: orgId,
        name: row.orgName,
        category: row.orgCategory,
        createdBy: actorId,
        status: 'active',
        createdAt: ts,
        updatedAt: ts,
      };
      await db.collection('organizations').doc(orgId).set({
        data: org as unknown as Record<string, unknown>,
      });
      orgByName.set(row.orgName, org);
      createdOrgIds.push(orgId);
    }

    // 2. 获取或创建学生档案
    let student = studentByNo.get(row.studentNo);
    if (!student) {
      const userId = newId('usr');
      const initialPassword = deriveInitialStudentPassword(row.studentNo);
      const { passwordHash, passwordSalt } = hashPassword(initialPassword);
      student = {
        id: userId,
        accountNo: row.studentNo,
        studentNo: row.studentNo,
        name: row.name,
        baseRole: 'student',
        status: 'active',
        passwordHash,
        passwordSalt,
        mustChangePassword: true,
        createdAt: ts,
        updatedAt: ts,
      };
      await db.collection('users').doc(userId).set({
        data: student as unknown as Record<string, unknown>,
      });
      studentByNo.set(row.studentNo, student);
      createdUserIds.push(userId);
    } else {
      if (!student.accountNo) {
        await db.collection('users').doc(student.id).update({
          data: { accountNo: row.studentNo, updatedAt: ts },
        });
        student = { ...student, accountNo: row.studentNo, updatedAt: ts };
        studentByNo.set(row.studentNo, student);
      }
      mergedUserIds.add(student.id);
    }

    // 3. 追加关联到新组织（保留原组织关系）
    const memberId = orgMemberDocId(org.id, student.id);
    const existingMember = await db.collection('orgMembers').doc(memberId).get();
    if (!existingMember.data) {
      const member: OrgMember = {
        id: memberId,
        orgId: org.id,
        userId: student.id,
        roleLabel: '成员',
        joinedAt: ts,
      };
      await db.collection('orgMembers').doc(memberId).set({
        data: member as unknown as Record<string, unknown>,
      });
      addedMemberCount += 1;
    }
  }

  await writeAuditLog(db, {
    actorId,
    action: 'roster.import.commit',
    scopeType: 'platform',
    scopeId: 'platform',
    after: {
      summary: preview.summary,
      createdUserIds,
      mergedUserIds: [...mergedUserIds],
      createdOrgIds,
      addedMemberCount,
    },
    createdAt: ts,
  });

  return {
    summary: preview.summary,
    createdUserIds,
    mergedUserIds: [...mergedUserIds],
    createdOrgIds,
    addedMemberCount,
  };
}

/**
 * 查询当前用户所属的全部自定义组织与关联课程。
 */
export async function getMyOrganizationsAndCourses(
  db: CoreDatabase,
  actorId: string
): Promise<{
  user: User;
  organizations: Organization[];
  courses: Course[];
}> {
  const user = await requireActiveUser(db, actorId);
  if (user.baseRole === 'student' && !user.studentNo) {
    return { user, organizations: [], courses: [] };
  }

  const [memberRes, orgsRes, bindingsRes, coursesRes] = await Promise.all([
    db.collection('orgMembers').where({ userId: actorId }).limit(200).get(),
    db.collection('organizations').where({}).limit(1000).get(),
    db.collection('courseOrgs').where({}).limit(2000).get(),
    db.collection('courses').where({}).limit(1000).get(),
  ]);

  const myOrgIds = new Set((memberRes.data as OrgMember[]).map((m) => m.orgId));
  const organizations = (orgsRes.data as Organization[]).filter((o) => myOrgIds.has(o.id));

  const myCourseIds = new Set<string>();
  for (const binding of bindingsRes.data as CourseOrg[]) {
    if (myOrgIds.has(binding.orgId)) {
      myCourseIds.add(binding.courseId);
    }
  }

  const courses = (coursesRes.data as Course[]).filter(
    (c) => myCourseIds.has(c.id) || c.teacherId === actorId
  );

  return { user, organizations, courses };
}

/**
 * 小程序一次认领：学生首次输入「学号 + 姓名」绑定当前 UnionID / OpenID，
 * 认领成功后双端自动可见其全部组织与课程。
 */
export async function claimStudentIdentity(
  db: CoreDatabase,
  actorId: string,
  input: ClaimStudentIdentityInput,
  now: () => number = Date.now
): Promise<{
  user: User;
  organizations: Organization[];
  courses: Course[];
}> {
  const actorUser = await requireActiveUser(db, actorId);
  const studentNo = assertNonEmptyString(input.studentNo, 'studentNo');
  const name = assertNonEmptyString(input.name, 'name');
  const ts = now();

  if (actorUser.studentNo && actorUser.studentNo !== studentNo) {
    throw new PermissionDeniedError(
      '当前微信账号已认领其他学号，如需更换请联系管理员解绑',
      403,
      'ALREADY_CLAIMED'
    );
  }

  const matchedRes = await db.collection('users').where({ studentNo }).limit(2).get();
  if (matchedRes.data.length === 0) {
    throw new Error(`未在名册中找到学号 ${studentNo}，请联系老师导入名册或核对学号`);
  }

  const targetStudent = matchedRes.data[0] as User;
  if (targetStudent.name.trim() !== name) {
    throw new PermissionDeniedError('学号与姓名不匹配，请核对后重试', 403, 'IDENTITY_MISMATCH');
  }

  if (targetStudent.id !== actorId) {
    const boundToOtherUnion =
      Boolean(targetStudent.unionId) && targetStudent.unionId !== actorUser.unionId;
    const boundToOtherOpenId =
      Boolean(targetStudent.miniProgramOpenId) &&
      targetStudent.miniProgramOpenId !== actorUser.miniProgramOpenId;

    if (boundToOtherUnion || boundToOtherOpenId) {
      throw new PermissionDeniedError(
        `学号 ${studentNo} 已被其他微信账号认领，请联系管理员核实解绑`,
        403,
        'ALREADY_CLAIMED_BY_OTHER'
      );
    }

    await db.runTransaction(async (tx) => {
      const updatedTarget: User = {
        ...targetStudent,
        ...(actorUser.unionId ? { unionId: actorUser.unionId } : {}),
        ...(actorUser.miniProgramOpenId
          ? { miniProgramOpenId: actorUser.miniProgramOpenId }
          : {}),
        unionIdPending: Boolean(actorUser.unionIdPending),
        updatedAt: ts,
      };
      await tx.collection('users').doc(targetStudent.id).set({
        data: updatedTarget as unknown as Record<string, unknown>,
      });

      const tempRef = tx.collection('users').doc(actorId);
      if (typeof tempRef.remove === 'function') {
        await tempRef.remove();
      } else {
        await tempRef.update({
          data: {
            unionId: null,
            miniProgramOpenId: null,
            status: 'disabled',
            updatedAt: ts,
          },
        });
      }

      await writeAuditLog(tx, {
        actorId: targetStudent.id,
        action: 'user.identity.claim',
        scopeType: 'platform',
        scopeId: 'platform',
        targetId: targetStudent.id,
        before: targetStudent,
        after: updatedTarget,
        createdAt: ts,
      });
    });
  }

  return getMyOrganizationsAndCourses(db, targetStudent.id);
}

/**
 * 管理员在 Web 端对误认领账号执行解绑（必填原因并写审计日志）。
 */
export async function unbindStudentIdentity(
  db: CoreDatabase,
  actorId: string,
  input: UnbindStudentIdentityInput,
  now: () => number = Date.now
): Promise<{ user: User }> {
  const userId = assertNonEmptyString(input.userId, 'userId');
  const reason = assertNonEmptyString(input.reason, 'reason');
  const ts = now();

  const ctx = await loadPermissionContext(db, actorId, { now: ts });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.PLATFORM_USER_UNBIND,
    scopeType: 'platform',
    scopeId: 'platform',
    targetUserId: userId,
    isWrite: true,
  });

  const targetRes = await db.collection('users').doc(userId).get();
  const targetUser = targetRes.data as User | undefined;
  if (!targetUser) {
    throw new Error(`User ${userId} not found`);
  }

  const unbound: User = {
    ...targetUser,
    updatedAt: ts,
  };
  delete unbound.unionId;
  delete unbound.miniProgramOpenId;
  delete unbound.webOpenId;
  unbound.unionIdPending = false;

  await db.collection('users').doc(userId).set({
    data: unbound as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'user.identity.unbind',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: userId,
    before: targetUser,
    after: unbound,
    reason,
    createdAt: ts,
  });

  return { user: unbound };
}

/**
 * 列出名册中的学生及其认领状态（供 Web 端查看与误认领解绑）。
 */
export async function listRosterStudents(
  db: CoreDatabase,
  actorId: string
): Promise<RosterStudentItem[]> {
  const user = await requireActiveUser(db, actorId);
  if (user.baseRole !== 'system_admin' && user.baseRole !== 'teacher') {
    throw new PermissionDeniedError('Only teachers or admins can view roster students', 403);
  }

  const [studentsRes, membersRes, orgsRes] = await Promise.all([
    db.collection('users').where({ baseRole: 'student' }).limit(5000).get(),
    db.collection('orgMembers').where({}).limit(10000).get(),
    db.collection('organizations').where({}).limit(1000).get(),
  ]);

  const orgMap = new Map<string, string>();
  for (const org of orgsRes.data as Organization[]) {
    orgMap.set(org.id, org.name);
  }

  const orgNamesByUser = new Map<string, string[]>();
  for (const member of membersRes.data as OrgMember[]) {
    const orgName = orgMap.get(member.orgId);
    if (!orgName) continue;
    const list = orgNamesByUser.get(member.userId) ?? [];
    list.push(orgName);
    orgNamesByUser.set(member.userId, list);
  }

  return (studentsRes.data as User[])
    .filter((s) => Boolean(s.studentNo))
    .sort((a, b) => (a.studentNo ?? '').localeCompare(b.studentNo ?? ''))
    .map((s) => ({
      id: s.id,
      studentNo: s.studentNo ?? '',
      name: s.name,
      isClaimed: Boolean(s.unionId || s.miniProgramOpenId),
      unionIdPending: Boolean(s.unionIdPending),
      orgNames: orgNamesByUser.get(s.id) ?? [],
      updatedAt: s.updatedAt,
    }));
}
