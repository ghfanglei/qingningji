import type { AuditLog, PermissionScopeType } from '../domain/types';

export interface DbCollectionLike {
  add(options: { data: Record<string, unknown> }): Promise<{ id?: string; _id?: string }>;
  doc(id: string): {
    set(options: { data: Record<string, unknown> }): Promise<unknown>;
    get(): Promise<{ data?: unknown }>;
    update(options: { data: Record<string, unknown> }): Promise<unknown>;
  };
}

export interface DbLike {
  collection(name: string): DbCollectionLike;
}

export interface AuditLogInput {
  id?: string;
  actorId: string;
  action: string;
  scopeType: PermissionScopeType;
  scopeId: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  createdAt?: number;
}

/**
 * 通用审计日志写入工具：记录操作人、动作、作用域、前后值快照与原因。
 */
export async function writeAuditLog(db: DbLike, entry: AuditLogInput): Promise<AuditLog> {
  if (!entry.actorId || !entry.action || !entry.scopeType || !entry.scopeId) {
    throw new Error('AuditLog requires actorId, action, scopeType, and scopeId');
  }

  const createdAt = entry.createdAt ?? Date.now();
  const id = entry.id ?? `audit_${createdAt}_${Math.random().toString(36).slice(2, 10)}`;

  const record: AuditLog = {
    id,
    actorId: entry.actorId,
    action: entry.action,
    scopeType: entry.scopeType,
    scopeId: entry.scopeId,
    ...(entry.targetId !== undefined ? { targetId: entry.targetId } : {}),
    ...(entry.before !== undefined ? { before: entry.before } : {}),
    ...(entry.after !== undefined ? { after: entry.after } : {}),
    ...(entry.reason !== undefined ? { reason: entry.reason } : {}),
    createdAt,
  };

  await db.collection('auditLogs').doc(id).set({ data: record as unknown as Record<string, unknown> });
  return record;
}
