import {
  assertNonEmptyString,
  PERMISSION_CODES,
  PermissionDeniedError,
  requirePermission,
  type Course,
  type PermissionScopeType,
} from '@qingning/shared';
import type { TaskDatabase } from './db';
import { loadTaskPermissionContext, requireActiveTaskUser } from './permission-context';

export interface PrivateFileRecord {
  id: string;
  fileId: string;
  fileName: string;
  sizeBytes: number;
  ownerId: string;
  scopeType: PermissionScopeType;
  scopeId: string;
  createdAt: number;
}

export type TemporaryUrlSigner = (fileId: string, ttlSeconds: number) => Promise<string>;

const DEFAULT_TEMP_URL_TTL_SECONDS = 300;

/**
 * 登记私有云存储文件元数据（用于后续归属权与课程/组织权限校验）。
 */
export async function registerPrivateFile(
  db: TaskDatabase,
  actorId: string,
  input: {
    fileId: string;
    fileName: string;
    sizeBytes: number;
    scopeType: PermissionScopeType;
    scopeId: string;
  },
  now: () => number = Date.now
): Promise<PrivateFileRecord> {
  await requireActiveTaskUser(db, actorId);
  const fileId = assertNonEmptyString(input.fileId, 'fileId');
  const fileName = assertNonEmptyString(input.fileName, 'fileName');
  const scopeId = assertNonEmptyString(input.scopeId, 'scopeId');

  const record: PrivateFileRecord = {
    id: fileId,
    fileId,
    fileName,
    sizeBytes: Number(input.sizeBytes) || 0,
    ownerId: actorId,
    scopeType: input.scopeType,
    scopeId,
    createdAt: now(),
  };

  await db.collection('files').doc(fileId).set({
    data: record as unknown as Record<string, unknown>,
  });

  return record;
}

/**
 * 校验私有文件归属权限后签发短时临时预览 URL。
 */
export async function getTemporaryFilePreviewUrl(
  db: TaskDatabase,
  actorId: string,
  fileId: string,
  signUrl: TemporaryUrlSigner,
  ttlSeconds = DEFAULT_TEMP_URL_TTL_SECONDS
): Promise<{ fileId: string; fileName: string; url: string; expiresInSeconds: number }> {
  const user = await requireActiveTaskUser(db, actorId);
  const id = assertNonEmptyString(fileId, 'fileId');

  const fileRes = await db.collection('files').doc(id).get();
  const file = fileRes.data as PrivateFileRecord | undefined;
  if (!file) {
    throw new Error(`Private file ${id} not found`);
  }

  let authorized = file.ownerId === actorId || user.baseRole === 'system_admin';
  if (!authorized) {
    let course: Course | undefined;
    if (file.scopeType === 'course') {
      const cRes = await db.collection('courses').doc(file.scopeId).get();
      course = cRes.data as Course | undefined;
    }
    const ctx = await loadTaskPermissionContext(db, actorId, {
      courseTeacherId: course?.teacherId,
      courseStatus: course?.status,
    });
    requirePermission(ctx, {
      permission: PERMISSION_CODES.TASK_READ,
      scopeType: file.scopeType,
      scopeId: file.scopeId,
      isWrite: false,
    });
    authorized = true;
  }

  if (!authorized) {
    throw new PermissionDeniedError('Not allowed to preview this private file', 403);
  }

  const url = await signUrl(file.fileId, ttlSeconds);
  return {
    fileId: file.fileId,
    fileName: file.fileName,
    url,
    expiresInSeconds: ttlSeconds,
  };
}
