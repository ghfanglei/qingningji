import type { Course, Organization, TaskItem, User } from '@qingning/shared';
import type { CoreDatabase } from './db';
import { getMyOrganizationsAndCourses } from './roster-service';

export interface CheckinSessionSummary {
  id: string;
  courseId?: string;
  orgId?: string;
  title: string;
  location?: string;
  status: string;
  dueAt?: number;
}

export interface StudentDailyTodos {
  user: User;
  organizations: Organization[];
  courses: Course[];
  pendingCheckins: CheckinSessionSummary[];
  pendingTasks: TaskItem[];
}

/**
 * 聚合当前学生所属全部组织与课程的「今日待办」（严格按所属组织/课程隔离数据）。
 */
export async function getStudentDailyTodos(
  db: CoreDatabase,
  actorId: string
): Promise<StudentDailyTodos> {
  const scope = await getMyOrganizationsAndCourses(db, actorId);
  if (scope.user.baseRole === 'student' && !scope.user.studentNo) {
    return {
      user: scope.user,
      organizations: [],
      courses: [],
      pendingCheckins: [],
      pendingTasks: [],
    };
  }

  const myOrgIds = new Set(scope.organizations.map((o) => o.id));
  const myCourseIds = new Set(scope.courses.map((c) => c.id));
  if (myOrgIds.size === 0 && myCourseIds.size === 0) {
    return {
      user: scope.user,
      organizations: scope.organizations,
      courses: scope.courses,
      pendingCheckins: [],
      pendingTasks: [],
    };
  }

  const [sessionsRes, tasksRes] = await Promise.all([
    db.collection('checkinSessions').where({ status: 'active' }).limit(200).get(),
    db.collection('tasks').where({ status: 'active' }).limit(200).get(),
  ]);

  const pendingCheckins = (sessionsRes.data as CheckinSessionSummary[]).filter(
    (s) =>
      (s.courseId && myCourseIds.has(s.courseId)) ||
      (s.orgId && myOrgIds.has(s.orgId))
  );

  const pendingTasks = (tasksRes.data as TaskItem[]).filter(
    (t) =>
      (t.courseId && myCourseIds.has(t.courseId)) ||
      (t.orgId && myOrgIds.has(t.orgId))
  );

  return {
    user: scope.user,
    organizations: scope.organizations,
    courses: scope.courses,
    pendingCheckins,
    pendingTasks,
  };
}
