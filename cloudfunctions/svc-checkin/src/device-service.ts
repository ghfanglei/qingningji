import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  PERMISSION_CODES,
  PermissionDeniedError,
  requirePermission,
  writeAuditLog,
} from '@qingning/shared';
import type { CheckinDatabase } from './db';
import { loadCheckinPermissionContext, requireActiveCheckinUser } from './permission-context';

export type CheckinDeviceStatus = 'pending' | 'approved' | 'rejected' | 'disabled';

export interface CheckinDevice {
  id: string;
  ownerId: string;
  name: string;
  uuid: string;
  major: number;
  minor: number;
  status: CheckinDeviceStatus;
  reviewedBy?: string;
  reviewedAt?: number;
  reviewRemark?: string;
  createdAt: number;
  updatedAt: number;
}

export interface RegisterCheckinDeviceInput {
  name: string;
  uuid: string;
  major: number;
  minor: number;
}

export interface UpdateCheckinDeviceInput {
  deviceId: string;
  name?: string;
  uuid?: string;
  major?: number;
  minor?: number;
}

export interface ReviewCheckinDeviceInput {
  deviceId: string;
  decision: 'approved' | 'rejected';
  reviewRemark?: string;
}

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

function assertBeaconInteger(value: unknown, field: string): number {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 0 || num > 65535) {
    throw new Error(`${field} must be an integer between 0 and 65535`);
  }
  return num;
}

function normalizeUuid(uuid: unknown): string {
  return assertNonEmptyString(uuid, 'uuid').toUpperCase();
}

/**
 * 教师登记随身 iBeacon 设备：
 * 普通教师登记默认 pending 需系统管理员审核通过；系统管理员登记默认直接 approved。
 */
export async function registerCheckinDevice(
  db: CheckinDatabase,
  actorId: string,
  input: RegisterCheckinDeviceInput,
  now: () => number = Date.now
): Promise<CheckinDevice> {
  const ts = now();
  const ctx = await loadCheckinPermissionContext(db, actorId, { now: ts });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.CHECKIN_DEVICE_MANAGE,
    scopeType: 'platform',
    scopeId: 'platform',
    isWrite: true,
  });

  const name = assertNonEmptyString(input.name, 'name');
  const uuid = normalizeUuid(input.uuid);
  const major = assertBeaconInteger(input.major, 'major');
  const minor = assertBeaconInteger(input.minor, 'minor');
  const id = newId('dev');

  const isAdmin = ctx.user?.baseRole === 'system_admin';
  const device: CheckinDevice = {
    id,
    ownerId: actorId,
    name,
    uuid,
    major,
    minor,
    status: isAdmin ? 'approved' : 'pending',
    ...(isAdmin ? { reviewedBy: actorId, reviewedAt: ts } : {}),
    createdAt: ts,
    updatedAt: ts,
  };

  await db.collection('checkinDevices').doc(id).set({
    data: device as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'checkin.device.register',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: id,
    after: device,
    createdAt: ts,
  });

  return device;
}

/**
 * 修改 iBeacon 设备信息：
 * 普通教师修改核心广播参数（UUID / Major / Minor）时，强制重置为 pending 复审。
 */
export async function updateCheckinDevice(
  db: CheckinDatabase,
  actorId: string,
  input: UpdateCheckinDeviceInput,
  now: () => number = Date.now
): Promise<CheckinDevice> {
  const deviceId = assertNonEmptyString(input.deviceId, 'deviceId');
  const existingRes = await db.collection('checkinDevices').doc(deviceId).get();
  const existing = existingRes.data as CheckinDevice | undefined;
  if (!existing) {
    throw new Error(`CheckinDevice ${deviceId} not found`);
  }

  const ts = now();
  const user = await requireActiveCheckinUser(db, actorId);
  if (user.baseRole !== 'system_admin' && existing.ownerId !== actorId) {
    throw new PermissionDeniedError('Only device owner or system_admin can update device', 403);
  }

  const nextName = input.name !== undefined ? assertNonEmptyString(input.name, 'name') : existing.name;
  const nextUuid = input.uuid !== undefined ? normalizeUuid(input.uuid) : existing.uuid;
  const nextMajor =
    input.major !== undefined ? assertBeaconInteger(input.major, 'major') : existing.major;
  const nextMinor =
    input.minor !== undefined ? assertBeaconInteger(input.minor, 'minor') : existing.minor;

  const coreParamChanged =
    nextUuid !== existing.uuid || nextMajor !== existing.major || nextMinor !== existing.minor;

  const nextStatus: CheckinDeviceStatus =
    coreParamChanged && user.baseRole !== 'system_admin' ? 'pending' : existing.status;

  const updated: CheckinDevice = {
    ...existing,
    name: nextName,
    uuid: nextUuid,
    major: nextMajor,
    minor: nextMinor,
    status: nextStatus,
    updatedAt: ts,
  };

  await db.collection('checkinDevices').doc(deviceId).set({
    data: updated as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'checkin.device.update',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: deviceId,
    before: existing,
    after: updated,
    createdAt: ts,
  });

  return updated;
}

/**
 * 系统管理员审核 iBeacon 设备登记。
 */
export async function reviewCheckinDevice(
  db: CheckinDatabase,
  actorId: string,
  input: ReviewCheckinDeviceInput,
  now: () => number = Date.now
): Promise<CheckinDevice> {
  const deviceId = assertNonEmptyString(input.deviceId, 'deviceId');
  const existingRes = await db.collection('checkinDevices').doc(deviceId).get();
  const existing = existingRes.data as CheckinDevice | undefined;
  if (!existing) {
    throw new Error(`CheckinDevice ${deviceId} not found`);
  }

  const ts = now();
  const ctx = await loadCheckinPermissionContext(db, actorId, { now: ts });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.PLATFORM_DEVICE_REVIEW,
    scopeType: 'platform',
    scopeId: 'platform',
    targetUserId: existing.ownerId,
    isWrite: true,
  });

  const reviewed: CheckinDevice = {
    ...existing,
    status: input.decision === 'rejected' ? 'rejected' : 'approved',
    reviewedBy: actorId,
    reviewedAt: ts,
    ...(input.reviewRemark?.trim() ? { reviewRemark: input.reviewRemark.trim() } : {}),
    updatedAt: ts,
  };

  await db.collection('checkinDevices').doc(deviceId).set({
    data: reviewed as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'checkin.device.review',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: deviceId,
    before: existing,
    after: reviewed,
    reason: input.reviewRemark?.trim() || undefined,
    createdAt: ts,
  });

  return reviewed;
}

/**
 * 停用 iBeacon 设备（停用后不可用于新考勤）。
 */
export async function disableCheckinDevice(
  db: CheckinDatabase,
  actorId: string,
  input: { deviceId: string; reason?: string },
  now: () => number = Date.now
): Promise<CheckinDevice> {
  const deviceId = assertNonEmptyString(input.deviceId, 'deviceId');
  const existingRes = await db.collection('checkinDevices').doc(deviceId).get();
  const existing = existingRes.data as CheckinDevice | undefined;
  if (!existing) {
    throw new Error(`CheckinDevice ${deviceId} not found`);
  }

  const ts = now();
  const user = await requireActiveCheckinUser(db, actorId);
  if (user.baseRole !== 'system_admin' && existing.ownerId !== actorId) {
    throw new PermissionDeniedError('Only device owner or system_admin can disable device', 403);
  }

  const disabled: CheckinDevice = {
    ...existing,
    status: 'disabled',
    updatedAt: ts,
  };

  await db.collection('checkinDevices').doc(deviceId).set({
    data: disabled as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'checkin.device.disable',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: deviceId,
    before: existing,
    after: disabled,
    reason: input.reason?.trim() || undefined,
    createdAt: ts,
  });

  return disabled;
}

/**
 * 列出 iBeacon 设备。
 */
export async function listCheckinDevices(
  db: CheckinDatabase,
  actorId: string,
  filter: { status?: CheckinDeviceStatus } = {}
): Promise<CheckinDevice[]> {
  const user = await requireActiveCheckinUser(db, actorId);
  const query: Record<string, unknown> = {};
  if (filter.status) query.status = filter.status;
  if (user.baseRole !== 'system_admin') {
    query.ownerId = actorId;
  }
  const res = await db.collection('checkinDevices').where(query).limit(500).get();
  return (res.data as CheckinDevice[]).sort((a, b) => b.createdAt - a.createdAt);
}
