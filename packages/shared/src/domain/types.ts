export type BaseRole = 'system_admin' | 'teacher' | 'student';

export type UserStatus = 'active' | 'disabled';

export interface User {
  id: string;
  unionId?: string;
  unionIdPending?: boolean;
  miniProgramOpenId?: string;
  webOpenId?: string;
  qqOpenId?: string;
  studentNo?: string;
  name: string;
  nickname?: string;
  avatarUrl?: string;
  baseRole: BaseRole;
  status: UserStatus;
  createdAt: number;
  updatedAt: number;
}

export interface Organization {
  id: string;
  name: string;
  category: string;
  description?: string;
  qqGroupId?: string;
  createdBy: string;
  status: 'active' | 'archived';
  createdAt: number;
  updatedAt: number;
}

export type OrgCreationRequestStatus = 'pending' | 'approved' | 'rejected';

export interface OrgCreationRequest {
  id: string;
  applicantId: string;
  orgName: string;
  category: string;
  reason: string;
  status: OrgCreationRequestStatus;
  reviewedBy?: string;
  reviewedAt?: number;
  reviewRemark?: string;
  createdOrgId?: string;
  createdAt: number;
  updatedAt: number;
}

export interface OrgMember {
  id: string;
  orgId: string;
  userId: string;
  roleLabel?: string;
  joinedAt: number;
}

export type CourseStatus = 'active' | 'archived';

export interface Course {
  id: string;
  teacherId: string;
  name: string;
  semester: string;
  description?: string;
  status: CourseStatus;
  reviewEnabled?: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CourseOrg {
  id: string;
  courseId: string;
  orgId: string;
  boundBy: string;
  createdAt: number;
}

export type PermissionScopeType = 'platform' | 'organization' | 'course';

export interface PermissionGrant {
  id: string;
  userId: string;
  scopeType: PermissionScopeType;
  scopeId: string;
  permissions: string[];
  grantedBy: string;
  expiresAt?: number | null;
  revokedAt?: number | null;
  createdAt: number;
  updatedAt: number;
}

export interface AuditLog {
  id: string;
  actorId: string;
  action: string;
  scopeType: PermissionScopeType;
  scopeId: string;
  targetId?: string;
  before?: unknown;
  after?: unknown;
  reason?: string;
  createdAt: number;
}

export type CheckinStatus = 'on_time' | 'late' | 'leave' | 'absent';

export interface CheckinRecord {
  id: string;
  sessionId: string;
  userId: string;
  status: CheckinStatus;
  checkedInAt?: number;
  createdAt: number;
}

export type TaskCategory = 'training' | 'homework';

export interface TaskItem {
  id: string;
  courseId?: string;
  orgId?: string;
  category: TaskCategory;
  title: string;
  description: string;
  status: 'draft' | 'active' | 'archived';
  createdAt: number;
}
