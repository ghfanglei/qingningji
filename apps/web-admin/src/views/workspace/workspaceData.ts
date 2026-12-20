import type { CoreApiClient } from '../../core/api';
import type { Store } from '../../core/store';
import type { WorkspaceState } from './workspaceState';

export function createWorkspaceLoader(api: CoreApiClient, store: Store<WorkspaceState>) {
  async function loadAiQueueForTask(taskId: string): Promise<void> {
    if (!taskId) {
      store.setState({ aiQueue: null });
      return;
    }
    const queue = await api.getAiReviewQueue(taskId).catch(() => null);
    store.setState({ selectedReviewTaskId: taskId, aiQueue: queue });
  }

  async function refreshAll(): Promise<void> {
    store.setState({ loading: true, errorMessage: null });
    try {
      const profile = store.getState().sessionProfile ?? (await api.getSessionProfile());
      const role = profile.user.baseRole;
      const caps = new Set(profile.capabilities);
      const isAdmin = role === 'system_admin';
      const isTeacher = role === 'teacher';
      const isStudent = role === 'student';

      const canManageOrg = isAdmin || isTeacher || caps.has('org:manage') || caps.has('course:manage');
      const canManageCheckin = isAdmin || isTeacher || caps.has('checkin:manage');
      const canManageTask = isAdmin || isTeacher || caps.has('task:manage');

      const [
        organizations,
        requests,
        courses,
        rosterStudents,
        checkinDevices,
        checkinSessions,
        leaveRequests,
        tasks,
        agentBrief,
        adminUsers,
        auditLogs,
        studentDashboard,
        studentTasks,
      ] = await Promise.all([
        canManageOrg ? api.listOrganizations().catch(() => []) : Promise.resolve([]),
        isAdmin ? api.listOrgRequests().catch(() => []) : Promise.resolve([]),
        canManageOrg ? api.listCourses().catch(() => []) : Promise.resolve([]),
        canManageOrg ? api.listRosterStudents().catch(() => []) : Promise.resolve([]),
        canManageCheckin ? api.listCheckinDevices().catch(() => []) : Promise.resolve([]),
        canManageCheckin ? api.listCheckinSessions().catch(() => []) : Promise.resolve([]),
        canManageCheckin ? api.listLeaveRequests().catch(() => []) : Promise.resolve([]),
        canManageTask ? api.listTasks().catch(() => []) : Promise.resolve([]),
        isTeacher || isAdmin ? api.getTeacherDailyBrief().catch(() => null) : Promise.resolve(null),
        isAdmin ? api.listAdminUsers().catch(() => []) : Promise.resolve([]),
        isAdmin ? api.listAuditLogs(50).catch(() => []) : Promise.resolve([]),
        isStudent ? api.getStudentLearningDashboard().catch(() => null) : Promise.resolve(null),
        isStudent ? api.listMyTasks().catch(() => []) : Promise.resolve([]),
      ]);

      const prevSelectedTaskId = store.getState().selectedReviewTaskId;
      const nextReviewTaskId =
        tasks.some((t) => t.id === prevSelectedTaskId)
          ? prevSelectedTaskId
          : (tasks[0]?.id ?? '');

      store.setState({
        sessionProfile: profile,
        organizations,
        requests,
        courses,
        rosterStudents,
        checkinDevices,
        checkinSessions,
        leaveRequests,
        tasks,
        agentBrief,
        adminUsers,
        auditLogs,
        studentDashboard,
        studentTasks,
        selectedReviewTaskId: nextReviewTaskId,
        loading: false,
      });

      if (nextReviewTaskId && (isTeacher || isAdmin)) {
        await loadAiQueueForTask(nextReviewTaskId);
      }
    } catch (err) {
      store.setState({
        loading: false,
        errorMessage: err instanceof Error ? err.message : '数据加载失败',
      });
    }
  }

  return {
    refreshAll,
    loadAiQueueForTask,
  };
}
