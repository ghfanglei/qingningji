import { randomUUID } from 'node:crypto';
import {
  assertNonEmptyString,
  PERMISSION_CODES,
  requirePermission,
  writeAuditLog,
  type OrgCreationRequest,
  type OrgCreationRequestStatus,
  type Organization,
  type OrgMember,
  type PermissionGrant,
} from '@qingning/shared';
import type { CoreDatabase } from './db';
import { loadPermissionContext, requireActiveUser } from './permission-context';

export interface CreateOrganizationInput {
  name: string;
  category: string;
  description?: string;
  qqGroupId?: string;
}

export interface UpdateOrganizationInput {
  orgId: string;
  name?: string;
  category?: string;
  description?: string;
  qqGroupId?: string;
  status?: 'active' | 'archived';
}

export interface SubmitOrgCreationRequestInput {
  orgName: string;
  category: string;
  reason: string;
}

export interface ReviewOrgCreationRequestInput {
  requestId: string;
  decision: 'approved' | 'rejected';
  reviewRemark?: string;
}

const ORG_LEADER_PERMISSIONS = [
  PERMISSION_CODES.ORG_READ,
  PERMISSION_CODES.ORG_UPDATE,
  PERMISSION_CODES.ORG_MEMBER_MANAGE,
  PERMISSION_CODES.ORG_PERMISSION_GRANT,
];

function newId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

/**
 * 教师与系统管理员直接创建自定义组织（支持自由命名、分类标签及预留 qqGroupId）。
 */
export async function createOrganization(
  db: CoreDatabase,
  actorId: string,
  input: CreateOrganizationInput,
  now: () => number = Date.now
): Promise<Organization> {
  const ctx = await loadPermissionContext(db, actorId, { now: now() });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.ORG_CREATE,
    scopeType: 'platform',
    scopeId: 'platform',
    isWrite: true,
  });

  const name = assertNonEmptyString(input.name, 'name');
  const category = assertNonEmptyString(input.category, 'category');
  const ts = now();
  const id = newId('org');

  const org: Organization = {
    id,
    name,
    category,
    ...(input.description?.trim() ? { description: input.description.trim() } : {}),
    ...(input.qqGroupId?.trim() ? { qqGroupId: input.qqGroupId.trim() } : {}),
    createdBy: actorId,
    status: 'active',
    createdAt: ts,
    updatedAt: ts,
  };

  await db.collection('organizations').doc(id).set({
    data: org as unknown as Record<string, unknown>,
  });

  const memberId = newId('mem');
  const creatorMember: OrgMember = {
    id: memberId,
    orgId: id,
    userId: actorId,
    roleLabel: '创建者',
    joinedAt: ts,
  };
  await db.collection('orgMembers').doc(memberId).set({
    data: creatorMember as unknown as Record<string, unknown>,
  });

  if (ctx.user?.baseRole !== 'system_admin') {
    const grantId = newId('grant');
    const grant: PermissionGrant = {
      id: grantId,
      userId: actorId,
      scopeType: 'organization',
      scopeId: id,
      permissions: ORG_LEADER_PERMISSIONS,
      grantedBy: actorId,
      createdAt: ts,
      updatedAt: ts,
    };
    await db.collection('permissionGrants').doc(grantId).set({
      data: grant as unknown as Record<string, unknown>,
    });
  }

  await writeAuditLog(db, {
    actorId,
    action: 'org.create',
    scopeType: 'organization',
    scopeId: id,
    targetId: id,
    after: org,
    createdAt: ts,
  });

  return org;
}

/**
 * 更新自定义组织信息（名称、分类标签、简介、qqGroupId 或状态）。
 */
export async function updateOrganization(
  db: CoreDatabase,
  actorId: string,
  input: UpdateOrganizationInput,
  now: () => number = Date.now
): Promise<Organization> {
  const orgId = assertNonEmptyString(input.orgId, 'orgId');
  const existingRes = await db.collection('organizations').doc(orgId).get();
  const existing = existingRes.data as Organization | undefined;
  if (!existing) {
    throw new Error(`Organization ${orgId} not found`);
  }

  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, { now: ts });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.ORG_UPDATE,
    scopeType: 'organization',
    scopeId: orgId,
    isWrite: true,
  });

  const updated: Organization = {
    ...existing,
    ...(input.name !== undefined ? { name: assertNonEmptyString(input.name, 'name') } : {}),
    ...(input.category !== undefined
      ? { category: assertNonEmptyString(input.category, 'category') }
      : {}),
    ...(input.description !== undefined ? { description: input.description.trim() } : {}),
    ...(input.qqGroupId !== undefined ? { qqGroupId: input.qqGroupId.trim() } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    updatedAt: ts,
  };

  await db.collection('organizations').doc(orgId).set({
    data: updated as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'org.update',
    scopeType: 'organization',
    scopeId: orgId,
    targetId: orgId,
    before: existing,
    after: updated,
    createdAt: ts,
  });

  return updated;
}

/**
 * 列出自定义组织列表。
 */
export async function listOrganizations(
  db: CoreDatabase,
  actorId: string,
  filter: { status?: 'active' | 'archived'; category?: string } = {}
): Promise<Organization[]> {
  await requireActiveUser(db, actorId);
  const query: Record<string, unknown> = {};
  if (filter.status) query.status = filter.status;
  if (filter.category) query.category = filter.category;

  const res = await db.collection('organizations').where(query).limit(500).get();
  return (res.data as Organization[]).sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * 学生（或普通用户）提交自定义社团创建申请，等待系统管理员审批。
 */
export async function submitOrgCreationRequest(
  db: CoreDatabase,
  actorId: string,
  input: SubmitOrgCreationRequestInput,
  now: () => number = Date.now
): Promise<OrgCreationRequest> {
  await requireActiveUser(db, actorId);

  const orgName = assertNonEmptyString(input.orgName, 'orgName');
  const category = assertNonEmptyString(input.category, 'category');
  const reason = assertNonEmptyString(input.reason, 'reason');
  const ts = now();
  const id = newId('orgreq');

  const request: OrgCreationRequest = {
    id,
    applicantId: actorId,
    orgName,
    category,
    reason,
    status: 'pending',
    createdAt: ts,
    updatedAt: ts,
  };

  await db.collection('orgCreationRequests').doc(id).set({
    data: request as unknown as Record<string, unknown>,
  });

  await writeAuditLog(db, {
    actorId,
    action: 'org.request.submit',
    scopeType: 'platform',
    scopeId: 'platform',
    targetId: id,
    after: request,
    reason,
    createdAt: ts,
  });

  return request;
}

/**
 * 列出社团创建申请：管理员可查看全部，其他用户仅查看本人提交的申请。
 */
export async function listOrgCreationRequests(
  db: CoreDatabase,
  actorId: string,
  filter: { status?: OrgCreationRequestStatus } = {}
): Promise<OrgCreationRequest[]> {
  const user = await requireActiveUser(db, actorId);
  const query: Record<string, unknown> = {};
  if (filter.status) query.status = filter.status;
  if (user.baseRole !== 'system_admin') {
    query.applicantId = actorId;
  }

  const res = await db.collection('orgCreationRequests').where(query).limit(500).get();
  return (res.data as OrgCreationRequest[]).sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * 系统管理员审批自定义社团创建申请：
 * 审批通过后自动创建组织、将申请人设为初始负责人并授予组织管理权限，全量写入审计日志。
 */
export async function reviewOrgCreationRequest(
  db: CoreDatabase,
  actorId: string,
  input: ReviewOrgCreationRequestInput,
  now: () => number = Date.now
): Promise<{
  request: OrgCreationRequest;
  organization?: Organization;
  leaderMember?: OrgMember;
}> {
  const requestId = assertNonEmptyString(input.requestId, 'requestId');
  const reqRes = await db.collection('orgCreationRequests').doc(requestId).get();
  const existing = reqRes.data as OrgCreationRequest | undefined;
  if (!existing) {
    throw new Error(`OrgCreationRequest ${requestId} not found`);
  }

  const ts = now();
  const ctx = await loadPermissionContext(db, actorId, { now: ts });
  requirePermission(ctx, {
    permission: PERMISSION_CODES.PLATFORM_ORG_REQUEST_REVIEW,
    scopeType: 'platform',
    scopeId: 'platform',
    targetUserId: existing.applicantId,
    isWrite: true,
  });

  if (existing.status !== 'pending') {
    throw new Error(`OrgCreationRequest ${requestId} has already been reviewed (${existing.status})`);
  }

  const reviewRemark = input.reviewRemark?.trim() || undefined;

  if (input.decision === 'rejected') {
    const rejected: OrgCreationRequest = {
      ...existing,
      status: 'rejected',
      reviewedBy: actorId,
      reviewedAt: ts,
      ...(reviewRemark ? { reviewRemark } : {}),
      updatedAt: ts,
    };
    await db.collection('orgCreationRequests').doc(requestId).set({
      data: rejected as unknown as Record<string, unknown>,
    });

    await writeAuditLog(db, {
      actorId,
      action: 'org.request.reject',
      scopeType: 'platform',
      scopeId: 'platform',
      targetId: requestId,
      before: existing,
      after: rejected,
      reason: reviewRemark,
      createdAt: ts,
    });

    return { request: rejected };
  }

  // 审批通过：事务内完成组织创建、初始负责人绑定、权限授予与申请状态更新
  return db.runTransaction(async (tx) => {
    const orgId = newId('org');
    const org: Organization = {
      id: orgId,
      name: existing.orgName,
      category: existing.category,
      createdBy: existing.applicantId,
      status: 'active',
      createdAt: ts,
      updatedAt: ts,
    };
    await tx.collection('organizations').doc(orgId).set({
      data: org as unknown as Record<string, unknown>,
    });

    const memberId = newId('mem');
    const leaderMember: OrgMember = {
      id: memberId,
      orgId,
      userId: existing.applicantId,
      roleLabel: '负责人',
      joinedAt: ts,
    };
    await tx.collection('orgMembers').doc(memberId).set({
      data: leaderMember as unknown as Record<string, unknown>,
    });

    const grantId = newId('grant');
    const grant: PermissionGrant = {
      id: grantId,
      userId: existing.applicantId,
      scopeType: 'organization',
      scopeId: orgId,
      permissions: ORG_LEADER_PERMISSIONS,
      grantedBy: actorId,
      createdAt: ts,
      updatedAt: ts,
    };
    await tx.collection('permissionGrants').doc(grantId).set({
      data: grant as unknown as Record<string, unknown>,
    });

    const approved: OrgCreationRequest = {
      ...existing,
      status: 'approved',
      reviewedBy: actorId,
      reviewedAt: ts,
      ...(reviewRemark ? { reviewRemark } : {}),
      createdOrgId: orgId,
      updatedAt: ts,
    };
    await tx.collection('orgCreationRequests').doc(requestId).set({
      data: approved as unknown as Record<string, unknown>,
    });

    await writeAuditLog(tx, {
      actorId,
      action: 'org.request.approve',
      scopeType: 'platform',
      scopeId: 'platform',
      targetId: requestId,
      before: existing,
      after: approved,
      reason: reviewRemark,
      createdAt: ts,
    });

    await writeAuditLog(tx, {
      actorId,
      action: 'org.create',
      scopeType: 'organization',
      scopeId: orgId,
      targetId: orgId,
      after: org,
      reason: `Approved from orgCreationRequest:${requestId}`,
      createdAt: ts,
    });

    return {
      request: approved,
      organization: org,
      leaderMember,
    };
  });
}
