import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  PERMISSION_CODES,
  requirePermission,
  writeAuditLog,
  type Course,
  type CourseOrg,
  type CourseStatus,
  type Organization,
} from '@qingning/shared';
import type { CoreDatabase } from './db';
import { loadPermissionContext, requireActiveUser } from './permission-context';

export interface CreateCourseInput {
  name: string;
  semester: string;
  description?: string;
  reviewEnabled?: boolean;
  orgIds?: string[];
}

export interface UpdateCourseInput {
  courseId: string;
  name?: string;
  semester?: string;
  description?: string;
  reviewEnabled?: boolean;
}

export interface ArchiveCourseInput {
  courseId: string;
  reason?: string;
}

export interface CourseOrgBindingInput {
  courseId: string;
  orgId: string;
}

export interface CourseWithOrgs extends Course {
  boundOrgs: Organization[];
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function courseOrgDocId(courseId: string, orgId: string): string {
  return `${courseId}__${orgId}`;
}

async function getCourseOrThrow(db: CoreDatabase, courseId: string): Promise<Course> {
  const res = await db.collection('courses').doc(courseId).get();
  const course = res.data as Course | undefined;
  if (!course) {
    throw new Error(`Course ${courseId} not found`);
  }
  return course;
}

async function getOrgOrThrow(db: CoreDatabase, orgId: string): Promise<Organization> {
  const res = await db.collection('organizations').doc(orgId).get();
  const org = res.data as Organization | undefined;
  if (!org) {
    throw new Error(`Organization ${orgId} not found`);
  }
  return org;
}

/**
 * 教师按学期创建一门或多门课程，并可同时绑定初始自定义组织。
 */
export async function createCourse(
  db: CoreDatabase,
  actorId: string,
  input: CreateCourseInput,
  now: () => number = Date.now
): Promise<Course> {
  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, { now: ts });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.COURSE_CREATE,
    scopeType: 'platform',
    scopeId: 'platform',
    isWrite: true,
  });

  const name = assertNonEmptyString(input.name, 'name');
  const semester = assertNonEmptyString(input.semester, 'semester');
  const id = newId('crs');

  const course: Course = {
    id,
    teacherId: actorId,
    name,
    semester,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    status: 'active',
    reviewEnabled: Boolean(input.reviewEnabled),
    createdAt: ts,
    updatedAt: ts,
  };

  await db.collection('courses').doc(id).set({
    data: course as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'course.create',
    scopeType: 'course',
    scopeId: id,
    targetId: id,
    after: course,
    createdAt: ts,
  });

  if (input.orgIds && input.orgIds.length > 0) {
    const uniqueOrgIds = [...new Set(input.orgIds.map((item) => item.trim()).filter(Boolean))];
    for (const orgId of uniqueOrgIds) {
      await bindCourseOrg(db, actorId, { courseId: id, orgId }, now);
    }
  }

  return course;
}

/**
 * 更新课程基本信息（已归档课程将被 requirePermission 拦截返回 403）。
 */
export async function updateCourse(
  db: CoreDatabase,
  actorId: string,
  input: UpdateCourseInput,
  now: () => number = Date.now
): Promise<Course> {
  const courseId = assertNonEmptyString(input.courseId, 'courseId');
  const existing = await getCourseOrThrow(db, courseId);

  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, {
    courseTeacherId: existing.teacherId,
    courseStatus: existing.status,
    now: ts,
  });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.COURSE_UPDATE,
    scopeType: 'course',
    scopeId: courseId,
    isWrite: true,
  });

  const updated: Course = {
    ...existing,
    ...(input.name !== undefined ? { name: assertNonEmptyString(input.name, 'name') } : {}),
    ...(input.semester !== undefined
      ? { semester: assertNonEmptyString(input.semester, 'semester') }
      : {}),
    ...(input.description !== undefined ? { description: input.description.trim() } : {}),
    ...(input.reviewEnabled !== undefined ? { reviewEnabled: input.reviewEnabled } : {}),
    updatedAt: ts,
  };

  await db.collection('courses').doc(courseId).set({
    data: updated as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'course.update',
    scopeType: 'course',
    scopeId: courseId,
    targetId: courseId,
    before: existing,
    after: updated,
    createdAt: ts,
  });

  return updated;
}

/**
 * 课程一键结课归档：archived 后锁定只读，任何写操作均返回 403。
 */
export async function archiveCourse(
  db: CoreDatabase,
  actorId: string,
  input: ArchiveCourseInput,
  now: () => number = Date.now
): Promise<Course> {
  const courseId = assertNonEmptyString(input.courseId, 'courseId');
  const existing = await getCourseOrThrow(db, courseId);

  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, {
    courseTeacherId: existing.teacherId,
    courseStatus: existing.status,
    now: ts,
  });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.COURSE_ARCHIVE,
    scopeType: 'course',
    scopeId: courseId,
    isWrite: true,
  });

  const archived: Course = {
    ...existing,
    status: 'archived',
    updatedAt: ts,
  };

  await db.collection('courses').doc(courseId).set({
    data: archived as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'course.archive',
    scopeType: 'course',
    scopeId: courseId,
    targetId: courseId,
    before: existing,
    after: archived,
    reason: input.reason?.trim() || undefined,
    createdAt: ts,
  });

  return archived;
}

/**
 * 建立课程与自定义组织的 N:N 绑定（幂等，归档课程禁止绑定）。
 */
export async function bindCourseOrg(
  db: CoreDatabase,
  actorId: string,
  input: CourseOrgBindingInput,
  now: () => number = Date.now
): Promise<CourseOrg> {
  const courseId = assertNonEmptyString(input.courseId, 'courseId');
  const orgId = assertNonEmptyString(input.orgId, 'orgId');

  const course = await getCourseOrThrow(db, courseId);
  await getOrgOrThrow(db, orgId);

  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, {
    courseTeacherId: course.teacherId,
    courseStatus: course.status,
    now: ts,
  });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.COURSE_UPDATE,
    scopeType: 'course',
    scopeId: courseId,
    isWrite: true,
  });

  const docId = courseOrgDocId(courseId, orgId);
  const existingRes = await db.collection('courseOrgs').doc(docId).get();
  if (existingRes.data) {
    return existingRes.data as CourseOrg;
  }

  const binding: CourseOrg = {
    id: docId,
    courseId,
    orgId,
    boundBy: actorId,
    createdAt: ts,
  };

  await db.collection('courseOrgs').doc(docId).set({
    data: binding as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'course.org.bind',
    scopeType: 'course',
    scopeId: courseId,
    targetId: orgId,
    after: binding,
    createdAt: ts,
  });

  return binding;
}

/**
 * 解除课程与自定义组织的 N:N 绑定（归档课程禁止解除）。
 */
export async function unbindCourseOrg(
  db: CoreDatabase,
  actorId: string,
  input: CourseOrgBindingInput,
  now: () => number = Date.now
): Promise<{ removed: boolean; courseId: string; orgId: string }> {
  const courseId = assertNonEmptyString(input.courseId, 'courseId');
  const orgId = assertNonEmptyString(input.orgId, 'orgId');

  const course = await getCourseOrThrow(db, courseId);

  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, {
    courseTeacherId: course.teacherId,
    courseStatus: course.status,
    now: ts,
  });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.COURSE_UPDATE,
    scopeType: 'course',
    scopeId: courseId,
    isWrite: true,
  });

  const docId = courseOrgDocId(courseId, orgId);
  const docRef = db.collection('courseOrgs').doc(docId);
  const existingRes = await docRef.get();
  if (!existingRes.data) {
    return { removed: false, courseId, orgId };
  }

  if (typeof docRef.remove === 'function') {
    await docRef.remove();
  } else {
    throw new Error('Database doc().remove() is required to unbind course organization');
  }

  await writeAuditLog(db, {
    actorId,
    action: 'course.org.unbind',
    scopeType: 'course',
    scopeId: courseId,
    targetId: orgId,
    before: existingRes.data,
    createdAt: ts,
  });

  return { removed: true, courseId, orgId };
}

/**
 * 查询课程列表及其已绑定的自定义组织列表。
 */
export async function listCourses(
  db: CoreDatabase,
  actorId: string,
  filter: { semester?: string; status?: CourseStatus; teacherId?: string } = {}
): Promise<CourseWithOrgs[]> {
  const user = await requireActiveUser(db, actorId);
  const query: Record<string, unknown> = {};
  if (filter.semester) query.semester = filter.semester;
  if (filter.status) query.status = filter.status;
  if (filter.teacherId) {
    query.teacherId = filter.teacherId;
  } else if (user.baseRole === 'teacher') {
    query.teacherId = actorId;
  }

  const [courseRes, bindingRes, orgRes] = await Promise.all([
    db.collection('courses').where(query).limit(500).get(),
    db.collection('courseOrgs').where({}).limit(2000).get(),
    db.collection('organizations').where({}).limit(500).get(),
  ]);

  const orgMap = new Map<string, Organization>();
  for (const org of orgRes.data as Organization[]) {
    orgMap.set(org.id, org);
  }

  const orgsByCourse = new Map<string, Organization[]>();
  for (const binding of bindingRes.data as CourseOrg[]) {
    const org = orgMap.get(binding.orgId);
    if (!org) continue;
    const list = orgsByCourse.get(binding.courseId) ?? [];
    list.push(org);
    orgsByCourse.set(binding.courseId, list);
  }

  return (courseRes.data as Course[])
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((course) => ({
      ...course,
      boundOrgs: orgsByCourse.get(course.id) ?? [],
    }));
}
