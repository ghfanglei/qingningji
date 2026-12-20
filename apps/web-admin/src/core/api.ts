import type {
  AuditLog,
  BaseRole,
  Course,
  OrgCreationRequest,
  Organization,
  PermissionGrant,
  PermissionScopeType,
  SafeUser,
  SessionProfile,
  UserStatus,
} from '@qingning/shared';

export interface CourseWithOrgs extends Course {
  boundOrgs: Organization[];
}

export interface RosterImportRow {
  studentNo: string;
  name: string;
  orgName: string;
  orgCategory?: string;
}

export interface RosterPreviewRow {
  rowIndex: number;
  studentNo: string;
  name: string;
  orgName: string;
  orgCategory: string;
  action: 'create_student' | 'merge_existing' | 'conflict';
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

export interface RosterStudentItem {
  id: string;
  studentNo: string;
  name: string;
  isClaimed: boolean;
  unionIdPending: boolean;
  orgNames: string[];
  updatedAt: number;
}

export interface ScopeMemberWithGrants {
  userId: string;
  name: string;
  studentNo?: string;
  baseRole: string;
  roleLabel?: string;
  grants: PermissionGrant[];
}

export interface CheckinDeviceItem {
  id: string;
  ownerId: string;
  name: string;
  uuid: string;
  major: number;
  minor: number;
  status: 'pending' | 'approved' | 'rejected' | 'disabled';
  createdAt: number;
}

export interface CheckinSessionItem {
  id: string;
  title: string;
  location: string;
  courseId?: string;
  orgIds: string[];
  deviceId: string;
  startAt: number;
  onTimeDeadline: number;
  endAt: number;
  participantSnapshot: string[];
  status: 'active' | 'closed';
}

export interface CheckinSessionDetail {
  session: CheckinSessionItem;
  counts: {
    totalParticipants: number;
    onTimeCount: number;
    lateCount: number;
    leaveCount: number;
    absentCount: number;
  };
  onTimeUserIds: string[];
  lateUserIds: string[];
  approvedLeaveUserIds: string[];
  absentUserIds: string[];
}

export interface LeaveRequestItem {
  id: string;
  sessionId: string;
  userId: string;
  reason: string;
  proofFileIds: string[];
  status: 'pending' | 'approved' | 'rejected';
  createdAt: number;
}

export interface TaskDefinitionItem {
  id: string;
  category: 'training' | 'homework';
  title: string;
  description: string;
  courseId?: string;
  orgIds: string[];
  onTimeDeadline: number;
  allowLate: boolean;
  lateDeadline?: number;
  onTimeCoef: number;
  lateCoef: number;
  participantSnapshot: string[];
  status: 'active' | 'archived';
}

export interface TaskParticipantItem {
  id: string;
  taskId: string;
  userId: string;
  latestVersion: number;
  status: 'not_submitted' | 'submitted' | 'returned' | 'graded';
  preserveOnTimeOnResubmit?: boolean;
  isOnTime?: boolean;
  appliedCoef?: number;
  rawScore?: number;
  finalScore?: number;
  feedback?: string;
  returnReason?: string;
  aiSuggestedScore?: number;
  aiFeedback?: string;
  aiConfidenceFlag?: 'high' | 'needs_manual_review';
}

export interface TaskSubmissionItem {
  id: string;
  taskId: string;
  userId: string;
  version: number;
  textContent?: string;
  linkUrl?: string;
  attachments: Array<{ fileId: string; fileName: string; sizeBytes: number; ext: string }>;
  isOnTime: boolean;
  appliedCoef: number;
  submittedAt: number;
}

export interface TaskGradingDetail {
  task: TaskDefinitionItem;
  participants: TaskParticipantItem[];
  submissions: TaskSubmissionItem[];
}

export interface TeacherDailyBrief {
  activeCourseCount: number;
  pendingLeaveCount: number;
  pendingSubmitTaskCount: number;
  readyToGradeCount: number;
  qqNoticeText: string;
}

export interface AgentChatReply {
  channel: string;
  text: string;
  qqNoticeText?: string;
  card?: { tool: string; data: Record<string, unknown> };
}

export interface AiReviewJobItem {
  id: string;
  taskId: string;
  status: 'queued' | 'processing' | 'completed';
  totalCount: number;
  processedCount: number;
}

export interface AiReviewQueueResponse {
  job: AiReviewJobItem | null;
  needsManualReview: TaskParticipantItem[];
  highConfidence: TaskParticipantItem[];
}

export interface StudentTaskListItem extends TaskDefinitionItem {
  myParticipant: TaskParticipantItem | null;
}

export interface StudentCourseLearningStatus {
  courseId: string;
  courseName: string;
  semester: string;
  attendance: {
    total: number;
    onTime: number;
    late: number;
    leave: number;
    absent: number;
    ratePercent: number;
  };
  training: {
    total: number;
    completed: number;
    returned: number;
    pending: number;
    completionRatePercent: number;
    avgScore: number | null;
  };
  homework: {
    total: number;
    completed: number;
    returned: number;
    pending: number;
    completionRatePercent: number;
    avgScore: number | null;
  };
}

export interface StudentLearningDashboard {
  courses: StudentCourseLearningStatus[];
  reminders: Array<{
    taskId: string;
    title: string;
    category: 'training' | 'homework';
    reason: 'pending' | 'returned';
  }>;
}

export interface GatewayClientConfig {
  endpoint?: string;
  getToken?: () => string | null;
}

export class ApiError extends Error {
  readonly code: string;
  readonly statusCode: number;

  constructor(message: string, statusCode = 500, code = 'API_ERROR') {
    super(message);
    this.name = 'ApiError';
    this.statusCode = statusCode;
    this.code = code;
  }
}

function resolveDefaultEndpoint(): string {
  const envUrl =
    typeof import.meta !== 'undefined' && import.meta.env
      ? import.meta.env.VITE_API_GATEWAY_URL?.trim()
      : '';
  if (envUrl) {
    return envUrl;
  }
  const winUrl = (globalThis as { __QINGNING_API_URL__?: string }).__QINGNING_API_URL__?.trim();
  return winUrl || '/api';
}

export function createCoreApiClient(config: GatewayClientConfig = {}) {
  const endpoint = config.endpoint ?? resolveDefaultEndpoint();

  const getToken =
    config.getToken ??
    (() => {
      try {
        return localStorage.getItem('qingning_session_token');
      } catch {
        return null;
      }
    });

  async function call<T>(route: string, payload: Record<string, unknown> = {}): Promise<T> {
    const token = getToken();
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify({ route, payload }),
    });

    const json = (await response.json()) as {
      ok?: boolean;
      data?: { ok?: boolean; data?: T };
      error?: { code?: string; message?: string };
    };

    if (!response.ok || json.ok === false) {
      throw new ApiError(
        json.error?.message ?? `请求失败 (${response.status})`,
        response.status,
        json.error?.code ?? 'REQUEST_FAILED'
      );
    }

    const serviceResult = json.data;
    if (serviceResult && typeof serviceResult === 'object' && 'data' in serviceResult) {
      return serviceResult.data as T;
    }
    return serviceResult as T;
  }

  return {
    loginByPassword: (input: { accountNo: string; password: string }) =>
      call<{
        token: string;
        expiresAt: number;
        mustChangePassword: boolean;
        sessionProfile: SessionProfile;
      }>('auth.loginByPassword', input),
    getSessionProfile: () => call<SessionProfile>('auth.getSessionProfile'),
    changePassword: (input: { oldPassword?: string; newPassword: string }) =>
      call<{ changed: true; sessionProfile: SessionProfile }>('auth.changePassword', input),
    unbindWechat: (input: { targetUserId?: string; reason?: string } = {}) =>
      call<{ unbound: true; userId: string }>('auth.unbindWechat', input),
    adminResetPassword: (input: { targetUserId: string; newPassword?: string; reason?: string }) =>
      call<{ reset: true; userId: string; mustChangePassword: true }>('admin.resetPassword', input),
    adminCreateUser: (input: {
      accountNo: string;
      name: string;
      baseRole: BaseRole;
      initialPassword?: string;
    }) => call<SafeUser>('admin.users.create', input),
    adminUpdateUserStatus: (input: {
      targetUserId: string;
      status: UserStatus;
      reason?: string;
    }) => call<SafeUser>('admin.users.updateStatus', input),
    listAdminUsers: () => call<SafeUser[]>('admin.users.list'),
    listAuditLogs: (limit = 100) => call<AuditLog[]>('admin.auditLogs', { limit }),
    startWebLogin: () =>
      call<{
        challengeId: string;
        verifier: string;
        expiresAt: number;
        qrCodeDataUrl: string | null;
      }>('auth.qrCreate'),
    pollWebLogin: (input: { challengeId: string; verifier: string }) =>
      call<{
        status: 'pending' | 'confirmed';
        token?: string;
        sessionToken?: string;
        expiresAt?: number;
        sessionProfile?: SessionProfile;
      }>('auth.qrPoll', input),
    logoutWebLogin: (sessionToken: string) =>
      call<void>('auth.web.logout', { sessionToken }),
    listOrganizations: () => call<Organization[]>('core.org.list'),
    createOrganization: (input: {
      name: string;
      category: string;
      qqGroupId?: string;
      description?: string;
    }) => call<Organization>('core.org.create', input),
    updateOrganization: (input: {
      orgId: string;
      name?: string;
      category?: string;
      qqGroupId?: string;
      description?: string;
      status?: 'active' | 'archived';
    }) => call<Organization>('core.org.update', input),
    listOrgRequests: () => call<OrgCreationRequest[]>('core.orgRequest.list'),
    reviewOrgRequest: (input: {
      requestId: string;
      decision: 'approved' | 'rejected';
      reviewRemark?: string;
    }) => call<{ request: OrgCreationRequest; organization?: Organization }>('core.orgRequest.review', input),
    listCourses: (filter: { semester?: string } = {}) =>
      call<CourseWithOrgs[]>('core.course.list', filter),
    createCourse: (input: {
      name: string;
      semester: string;
      description?: string;
      orgIds?: string[];
    }) => call<Course>('core.course.create', input),
    archiveCourse: (input: { courseId: string; reason?: string }) =>
      call<Course>('core.course.archive', input),
    bindCourseOrg: (input: { courseId: string; orgId: string }) =>
      call<unknown>('core.course.bindOrg', input),
    unbindCourseOrg: (input: { courseId: string; orgId: string }) =>
      call<unknown>('core.course.unbindOrg', input),
    previewRosterImport: (rows: RosterImportRow[]) =>
      call<RosterImportPreview>('core.roster.preview', { rows }),
    commitRosterImport: (rows: RosterImportRow[]) =>
      call<{ summary: RosterImportPreview['summary'] }>('core.roster.commit', { rows }),
    listRosterStudents: () => call<RosterStudentItem[]>('core.roster.students'),
    unbindStudentIdentity: (input: { userId: string; reason: string }) =>
      call<unknown>('core.user.unbind', input),
    listScopeMembers: (input: { scopeType: PermissionScopeType; scopeId: string }) =>
      call<ScopeMemberWithGrants[]>('core.permission.members', input),
    grantMemberPermissions: (input: {
      userId: string;
      scopeType: PermissionScopeType;
      scopeId: string;
      permissions: string[];
      presetKey?: string;
      expiresAt?: number | null;
      reason?: string;
    }) => call<PermissionGrant>('core.permission.grant', input),
    revokePermissionGrant: (input: { grantId: string; reason?: string }) =>
      call<PermissionGrant>('core.permission.revoke', input),
    listCheckinDevices: () => call<CheckinDeviceItem[]>('checkin.device.list'),
    registerCheckinDevice: (input: {
      name: string;
      uuid: string;
      major: number;
      minor: number;
    }) => call<CheckinDeviceItem>('checkin.device.register', input),
    reviewCheckinDevice: (input: {
      deviceId: string;
      decision: 'approved' | 'rejected';
      reviewRemark?: string;
    }) => call<CheckinDeviceItem>('checkin.device.review', input),
    disableCheckinDevice: (input: { deviceId: string; reason?: string }) =>
      call<CheckinDeviceItem>('checkin.device.disable', input),
    listCheckinSessions: () => call<CheckinSessionItem[]>('checkin.session.list'),
    createCheckinSession: (input: {
      title: string;
      location: string;
      courseId?: string;
      orgIds?: string[];
      deviceId: string;
      startAt: number;
      onTimeDeadline: number;
      endAt: number;
    }) => call<CheckinSessionItem>('checkin.session.create', input),
    getCheckinSessionDetail: (sessionId: string) =>
      call<CheckinSessionDetail>('checkin.session.detail', { sessionId }),
    manualSupplementCheckin: (input: {
      sessionId: string;
      targetUserId: string;
      status: 'on_time' | 'late';
      reason: string;
    }) => call<unknown>('checkin.record.supplement', input),
    listLeaveRequests: () => call<LeaveRequestItem[]>('checkin.leave.list'),
    reviewLeaveRequest: (input: {
      leaveRequestId: string;
      decision: 'approved' | 'rejected';
      reviewRemark?: string;
    }) => call<LeaveRequestItem>('checkin.leave.review', input),
    listTasks: (category?: 'training' | 'homework') =>
      call<TaskDefinitionItem[]>('task.list', category ? { category } : {}),
    listMyTasks: (category?: 'training' | 'homework') =>
      call<StudentTaskListItem[]>('task.mine', category ? { category } : {}),
    submitTaskWork: (input: {
      taskId: string;
      textContent?: string;
      linkUrl?: string;
      attachments?: Array<{ fileId: string; fileName: string; sizeBytes: number }>;
      idempotencyKey?: string;
    }) => call<unknown>('task.submit', input),
    getStudentLearningDashboard: () => call<StudentLearningDashboard>('task.studentDashboard'),
    createTask: (input: {
      category: 'training' | 'homework';
      title: string;
      description?: string;
      courseId?: string;
      orgIds?: string[];
      rubric?: string;
      onTimeDeadline: number;
      allowLate?: boolean;
      lateDeadline?: number;
      onTimeCoef?: number;
      lateCoef?: number;
    }) => call<TaskDefinitionItem>('task.create', input),
    getTaskDetail: (taskId: string) => call<TaskGradingDetail>('task.detail', { taskId }),
    returnTaskSubmission: (input: {
      taskId: string;
      targetUserId: string;
      preserveOnTimeOnResubmit: boolean;
      reason: string;
    }) => call<TaskParticipantItem>('task.return', input),
    gradeTaskSubmission: (input: {
      taskId: string;
      targetUserId: string;
      rawScore: number;
      feedback?: string;
      reason?: string;
    }) => call<TaskParticipantItem>('task.grade', input),
    getTaskFilePreviewUrl: (fileId: string) =>
      call<{ fileId: string; fileName: string; url: string }>('task.file.previewUrl', { fileId }),
    exportFiveInOneReport: (input: {
      courseId?: string;
      orgId?: string;
      checkinSessionIds: string[];
      trainingTaskIds: string[];
      homeworkTaskIds: string[];
    }) =>
      call<{ sheets: Array<{ name: string; rows: Array<Array<string | number>> }> }>(
        'task.exportData',
        input
      ),
    getTeacherDailyBrief: () => call<TeacherDailyBrief>('agent.brief'),
    sendAgentChat: (message: string) =>
      call<AgentChatReply>('agent.chat', { message, channel: 'web_sidebar' }),
    confirmAgentDraft: (input: {
      draftId: string;
      overrides?: Record<string, unknown>;
    }) => call<{ qqNoticeText: string }>('agent.confirmDraft', input),
    startBatchAiReview: (input: { taskId: string; focusPrompt?: string }) =>
      call<AiReviewJobItem>('agent.aiReview.start', input),
    stepBatchAiReview: (jobId: string) =>
      call<AiReviewJobItem>('agent.aiReview.step', { jobId }),
    getAiReviewQueue: (taskId: string) =>
      call<AiReviewQueueResponse>('agent.aiReview.queue', { taskId }),
    confirmAiGrades: (input: {
      taskId: string;
      items: Array<{ userId: string; rawScore: number; feedback?: string }>;
    }) => call<{ confirmedCount: number }>('agent.aiReview.confirm', input),
  };
}

export type CoreApiClient = ReturnType<typeof createCoreApiClient>;
