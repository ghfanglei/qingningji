import type {
  AuditLog,
  BaseRole,
  OrgCreationRequest,
  Organization,
  PermissionScopeType,
  SafeUser,
  SessionProfile,
} from '@qingning/shared';
import type { AgentChatMessage } from '../../components/AgentWorkbenchSection';
import type { TaskStatusFilter } from '../../components/TaskSection';
import type {
  AiReviewQueueResponse,
  CheckinDeviceItem,
  CheckinSessionDetail,
  CheckinSessionItem,
  CourseWithOrgs,
  LeaveRequestItem,
  RosterImportPreview,
  RosterImportRow,
  RosterStudentItem,
  ScopeMemberWithGrants,
  StudentLearningDashboard,
  StudentTaskListItem,
  TaskDefinitionItem,
  TaskGradingDetail,
  TeacherDailyBrief,
} from '../../core/api';
import type { NavItem } from '../../layout/AppShell';

export type WorkspaceTab =
  | 'student-home'
  | 'workbench'
  | 'org-course'
  | 'checkin'
  | 'tasks'
  | 'admin-overview';

export interface WorkspaceState extends Record<string, unknown> {
  sessionProfile: SessionProfile | null;
  activeTab: WorkspaceTab;
  // 账号与权限
  adminUsers: SafeUser[];
  auditLogs: AuditLog[];
  adminSearchKeyword: string;
  adminRoleFilter: 'all' | BaseRole;
  showAdminCreateForm: boolean;
  // 学生主页
  studentDashboard: StudentLearningDashboard | null;
  studentTasks: StudentTaskListItem[];
  studentTaskTab: 'training' | 'homework';
  studentSubmitTask: StudentTaskListItem | null;
  // AI 助教
  agentBrief: TeacherDailyBrief | null;
  agentMessages: AgentChatMessage[];
  selectedReviewTaskId: string;
  aiQueue: AiReviewQueueResponse | null;
  // 班级与名单
  organizations: Organization[];
  requests: OrgCreationRequest[];
  courses: CourseWithOrgs[];
  rosterRows: RosterImportRow[];
  rosterPreview: RosterImportPreview | null;
  rosterStudents: RosterStudentItem[];
  unbindTargetUserId: string | null;
  showCreateOrgForm: boolean;
  showCreateCourseForm: boolean;
  // 考勤
  checkinSubTab: 'sessions' | 'devices' | 'leaves';
  checkinDevices: CheckinDeviceItem[];
  checkinSessions: CheckinSessionItem[];
  activeCheckinDetail: CheckinSessionDetail | null;
  leaveRequests: LeaveRequestItem[];
  supplementTarget: { sessionId: string; userId: string } | null;
  // 任务（实训 / 作业）
  taskCategory: 'training' | 'homework';
  tasks: TaskDefinitionItem[];
  activeTaskDetail: TaskGradingDetail | null;
  taskStatusFilter: TaskStatusFilter;
  taskReturnTarget: { taskId: string; userId: string } | null;
  taskGradeTarget: { taskId: string; userId: string } | null;
  // 权限分配弹窗
  permModal: {
    scopeType: PermissionScopeType;
    scopeId: string;
    scopeName: string;
    members: ScopeMemberWithGrants[];
    selectedMemberId: string | null;
    selectedPresetKey: string | null;
    selectedPermissions: string[];
    expiresOption: string;
  } | null;
  // 全局反馈
  loading: boolean;
  errorMessage: string | null;
  noticeMessage: string | null;
}

export function buildNavItems(profile: SessionProfile | null): NavItem[] {
  if (!profile) {
    return [{ id: 'org-course', label: '班级与名单' }];
  }
  const role = profile.user.baseRole;
  const caps = new Set(profile.capabilities);

  if (role === 'system_admin') {
    return [
      { id: 'admin-overview', label: '账号与权限' },
      { id: 'org-course', label: '班级与名单' },
      { id: 'checkin', label: '考勤' },
      { id: 'tasks', label: '任务' },
      { id: 'workbench', label: 'AI 助教' },
    ];
  }

  if (role === 'teacher') {
    return [
      { id: 'workbench', label: 'AI 助教' },
      { id: 'org-course', label: '班级与名单' },
      { id: 'checkin', label: '考勤' },
      { id: 'tasks', label: '任务' },
    ];
  }

  const items: NavItem[] = [{ id: 'student-home', label: '待办' }];
  if (caps.has('checkin:manage')) items.push({ id: 'checkin', label: '考勤' });
  if (caps.has('task:manage')) items.push({ id: 'tasks', label: '任务' });
  if (caps.has('org:manage') || caps.has('course:manage')) {
    items.push({ id: 'org-course', label: '班级与名单' });
  }
  return items;
}

export function defaultTabForProfile(profile: SessionProfile | null): WorkspaceTab {
  if (!profile) return 'org-course';
  if (profile.user.baseRole === 'system_admin') return 'admin-overview';
  if (profile.user.baseRole === 'teacher') return 'workbench';
  return 'student-home';
}

export function createInitialWorkspaceState(
  initialProfile: SessionProfile | null
): WorkspaceState {
  return {
    sessionProfile: initialProfile,
    activeTab: defaultTabForProfile(initialProfile),
    adminUsers: [],
    auditLogs: [],
    adminSearchKeyword: '',
    adminRoleFilter: 'all',
    showAdminCreateForm: false,
    studentDashboard: null,
    studentTasks: [],
    studentTaskTab: 'training',
    studentSubmitTask: null,
    agentBrief: null,
    agentMessages: [],
    selectedReviewTaskId: '',
    aiQueue: null,
    organizations: [],
    requests: [],
    courses: [],
    rosterRows: [],
    rosterPreview: null,
    rosterStudents: [],
    unbindTargetUserId: null,
    showCreateOrgForm: false,
    showCreateCourseForm: false,
    checkinSubTab: 'sessions',
    checkinDevices: [],
    checkinSessions: [],
    activeCheckinDetail: null,
    leaveRequests: [],
    supplementTarget: null,
    taskCategory: 'training',
    tasks: [],
    activeTaskDetail: null,
    taskStatusFilter: 'all',
    taskReturnTarget: null,
    taskGradeTarget: null,
    permModal: null,
    loading: false,
    errorMessage: null,
    noticeMessage: null,
  };
}
