import {
  PERMISSION_CODES,
  PermissionDeniedError,
  type CourseStatus,
  type PermissionContext,
  type PermissionGrant,
  type User,
} from '@qingning/shared';
import type { TaskDatabase } from './db';

export interface LoadTaskPermissionOptions {
  courseTeacherId?: string;
  courseStatus?: CourseStatus;
  now?: number;
}

const TEACHER_TASK_PLATFORM_PERMISSIONS = [
  PERMISSION_CODES.TASK_CREATE,
  PERMISSION_CODES.TASK_READ,
  PERMISSION_CODES.STATS_READ,
  PERMISSION_CODES.STATS_EXPORT,
];

export async function loadTaskPermissionContext(
  db: TaskDatabase,
  userId: string,
  options: LoadTaskPermissionOptions = {}
): Promise<PermissionContext> {
  const now = options.now ?? Date.now();
  if (!userId) {
    return { userId: '', user: null, grants: [], now };
  }

  const userRes = await db.collection('users').doc(userId).get();
  const user = (userRes.data as User | undefined) ?? null;
  if (!user) {
    return { userId, user: null, grants: [], now };
  }

  const grantRes = await db
    .collection('permissionGrants')
    .where({ userId })
    .limit(200)
    .get();
  const grants = [...(grantRes.data as PermissionGrant[])];

  if (user.baseRole === 'teacher') {
    grants.push({
      id: `virtual_teacher_task_${user.id}`,
      userId: user.id,
      scopeType: 'platform',
      scopeId: 'platform',
      permissions: TEACHER_TASK_PLATFORM_PERMISSIONS,
      grantedBy: 'system',
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    });
  }

  return {
    userId,
    user,
    grants,
    courseTeacherId: options.courseTeacherId,
    courseStatus: options.courseStatus,
    now,
  };
}

export async function requireActiveTaskUser(db: TaskDatabase, userId: string): Promise<User> {
  if (!userId) {
    throw new PermissionDeniedError('Authenticated user is required', 401, 'UNAUTHENTICATED');
  }
  const userRes = await db.collection('users').doc(userId).get();
  const user = userRes.data as User | undefined;
  if (!user) {
    throw new PermissionDeniedError('Authenticated user is required', 401, 'UNAUTHENTICATED');
  }
  if (user.status !== 'active') {
    throw new PermissionDeniedError('User account is disabled', 403, 'USER_DISABLED');
  }
  return user;
}
