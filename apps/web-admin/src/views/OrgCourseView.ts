import type { SessionProfile } from '@qingning/shared';
import { renderAdminOverviewSection } from '../components/AdminOverviewSection';
import { renderAgentWorkbenchSection } from '../components/AgentWorkbenchSection';
import { renderCheckinSection } from '../components/CheckinSection';
import { renderCourseSection } from '../components/CourseSection';
import { renderExportSection } from '../components/ExportSection';
import { renderOrgSection } from '../components/OrgSection';
import { renderPermissionModal } from '../components/PermissionModal';
import { renderRosterSection } from '../components/RosterSection';
import { renderStudentWorkspaceSection } from '../components/StudentWorkspaceSection';
import { renderTaskSection } from '../components/TaskSection';
import type { CoreApiClient } from '../core/api';
import { delegate, el, mountChildren } from '../core/dom';
import { createStore } from '../core/store';
import { mountAppShell } from '../layout/AppShell';
import { handleAdminClick, handleAdminSubmit } from './workspace/adminHandlers';
import { handleCheckinClick, handleCheckinSubmit } from './workspace/checkinHandlers';
import {
  handleOrgRosterClick,
  handleOrgRosterSubmit,
  handleRosterFileUpload,
} from './workspace/orgRosterHandlers';
import { handleTeachingClick, handleTeachingSubmit } from './workspace/teachingHandlers';
import { createWorkspaceLoader } from './workspace/workspaceData';
import {
  buildNavItems,
  createInitialWorkspaceState,
  type WorkspaceState,
  type WorkspaceTab,
} from './workspace/workspaceState';

export function mountOrgCourseView(
  container: HTMLElement,
  api: CoreApiClient,
  options: {
    initialProfile?: SessionProfile | null;
    onOpenChangePassword?: () => void;
    onLogout?: () => void;
  } = {}
): { refresh: () => Promise<void>; destroy: () => void } {
  const initialProfile = options.initialProfile ?? null;
  const store = createStore<WorkspaceState>(createInitialWorkspaceState(initialProfile));
  const loader = createWorkspaceLoader(api, store);

  let noticeTimer: number | null = null;
  function notify(message: string) {
    if (noticeTimer !== null) window.clearTimeout(noticeTimer);
    store.setState({ noticeMessage: message, errorMessage: null });
    noticeTimer = window.setTimeout(() => {
      store.setState({ noticeMessage: null });
    }, 3000);
  }

  function setError(err: unknown, fallback: string) {
    store.setState({
      loading: false,
      errorMessage: err instanceof Error ? err.message : fallback,
    });
  }

  function switchTab(nextId: string) {
    const tab = nextId as WorkspaceTab;
    const navItems = buildNavItems(store.getState().sessionProfile);
    const matched = navItems.find((i) => i.id === tab);
    if (!matched) return;
    store.setState({ activeTab: tab, errorMessage: null });
    shell.setActiveNav(tab, matched.label);
  }

  const navItems = buildNavItems(initialProfile);
  const shell = mountAppShell(container, {
    profile: initialProfile!,
    navItems,
    activeNavId: store.getState().activeTab,
    onSelectNav: switchTab,
    onReload: () => void loader.refreshAll(),
    onChangePassword: () => options.onOpenChangePassword?.(),
    onLogout: () => options.onLogout?.(),
  });

  const bannerBox = el('div', { 'data-region': 'banner' });
  const toastBox = el('div', { 'data-region': 'toast' });
  const bodyBox = el('div', { 'data-region': 'body' });
  const modalBox = el('div', { 'data-region': 'modal' });
  mountChildren(shell.workspaceEl, [bannerBox, toastBox, bodyBox, modalBox]);

  function renderBanner(state: WorkspaceState) {
    mountChildren(
      toastBox,
      state.noticeMessage ? [el('div', { className: 'qn-toast' }, [state.noticeMessage])] : []
    );
    const items: HTMLElement[] = [];
    if (state.errorMessage) {
      items.push(
        el('div', { className: 'qn-banner qn-banner-error' }, [
          state.errorMessage,
          el(
            'button',
            {
              type: 'button',
              className: 'qn-btn-ghost qn-btn-sm',
              'data-action': 'dismiss-banner',
            },
            ['关闭']
          ),
        ])
      );
    }
    mountChildren(bannerBox, items);
  }

  function renderBody(state: WorkspaceState) {
    if (state.activeTab === 'admin-overview') {
      renderAdminOverviewSection(bodyBox, {
        users: state.adminUsers,
        auditLogs: state.auditLogs,
        currentUserId: state.sessionProfile?.user.id ?? '',
        searchKeyword: state.adminSearchKeyword,
        roleFilter: state.adminRoleFilter,
        showCreateForm: state.showAdminCreateForm,
        loading: state.loading,
      });
      return;
    }

    if (state.activeTab === 'student-home' && state.sessionProfile) {
      renderStudentWorkspaceSection(bodyBox, {
        profile: state.sessionProfile,
        dashboard: state.studentDashboard,
        myTasks: state.studentTasks,
        activeTaskTab: state.studentTaskTab,
        submitModalTask: state.studentSubmitTask,
        loading: state.loading,
      });
      return;
    }

    if (state.activeTab === 'workbench') {
      renderAgentWorkbenchSection(bodyBox, {
        brief: state.agentBrief,
        messages: state.agentMessages,
        tasks: state.tasks,
        selectedReviewTaskId: state.selectedReviewTaskId,
        aiQueue: state.aiQueue,
        loading: state.loading,
      });
      return;
    }

    if (state.activeTab === 'checkin') {
      renderCheckinSection(bodyBox, {
        subTab: state.checkinSubTab,
        devices: state.checkinDevices,
        sessions: state.checkinSessions,
        activeDetail: state.activeCheckinDetail,
        leaves: state.leaveRequests,
        courses: state.courses,
        organizations: state.organizations,
        supplementTarget: state.supplementTarget,
        loading: state.loading,
      });
      return;
    }

    if (state.activeTab === 'tasks') {
      renderTaskSection(bodyBox, {
        category: state.taskCategory,
        tasks: state.tasks,
        activeDetail: state.activeTaskDetail,
        statusFilter: state.taskStatusFilter,
        courses: state.courses,
        organizations: state.organizations,
        returnTarget: state.taskReturnTarget,
        gradeTarget: state.taskGradeTarget,
        aiQueue: state.aiQueue,
        loading: state.loading,
      });
      return;
    }

    // 班级与名单（组合：班级、课程、名单导入、报表导出）
    const orgEl = el('div');
    const courseEl = el('div');
    const rosterEl = el('div');
    const exportEl = el('div');
    renderOrgSection(orgEl, {
      organizations: state.organizations,
      requests: state.requests,
      showCreateForm: state.showCreateOrgForm,
      loading: state.loading,
    });
    renderCourseSection(courseEl, {
      courses: state.courses,
      organizations: state.organizations,
      showCreateForm: state.showCreateCourseForm,
      loading: state.loading,
    });
    renderRosterSection(rosterEl, {
      preview: state.rosterPreview,
      students: state.rosterStudents,
      unbindTargetUserId: state.unbindTargetUserId,
      loading: state.loading,
    });
    renderExportSection(exportEl, {
      courses: state.courses,
      organizations: state.organizations,
      sessions: state.checkinSessions,
      tasks: state.tasks,
      loading: state.loading,
    });
    mountChildren(bodyBox, [orgEl, courseEl, rosterEl, exportEl]);
  }

  function renderAll(state: WorkspaceState) {
    renderBanner(state);
    renderBody(state);
    renderPermissionModal(
      modalBox,
      state.permModal ? { ...state.permModal, loading: state.loading } : null
    );
  }

  const handlerCtx = {
    api,
    store,
    refreshAll: loader.refreshAll,
    loadAiQueueForTask: loader.loadAiQueueForTask,
    onSwitchTab: switchTab,
    notify,
    setError,
  };

  const unsubClick = delegate(shell.workspaceEl, 'click', '[data-action]', async (_e, target) => {
    const action = target.dataset.action ?? '';
    if (action === 'dismiss-banner') {
      store.setState({ errorMessage: null, noticeMessage: null });
      return;
    }
    if (await handleAdminClick(handlerCtx, action, target)) return;
    if (await handleOrgRosterClick(handlerCtx, action, target)) return;
    if (await handleCheckinClick(handlerCtx, action, target)) return;
    await handleTeachingClick(handlerCtx, action, target);
  });

  const unsubSubmit = delegate(shell.workspaceEl, 'submit', 'form[data-form]', async (e, target) => {
    e.preventDefault();
    const form = target as HTMLFormElement;
    const formName = form.dataset.form ?? '';
    if (await handleAdminSubmit(handlerCtx, formName, form)) return;
    if (await handleOrgRosterSubmit(handlerCtx, formName, form)) return;
    if (await handleCheckinSubmit(handlerCtx, formName, form)) return;
    await handleTeachingSubmit(handlerCtx, formName, form);
  });

  const unsubChange = delegate(shell.workspaceEl, 'change', '[data-action]', async (_e, target) => {
    const action = target.dataset.action ?? '';
    if (action === 'upload-roster-file') {
      await handleRosterFileUpload(handlerCtx, target as HTMLInputElement);
      return;
    }
    if (action === 'select-review-task') {
      const taskId = (target as HTMLSelectElement).value;
      await loader.loadAiQueueForTask(taskId);
      return;
    }
    if (action === 'toggle-perm-code') {
      const pm = store.getState().permModal;
      const code = target.dataset.code ?? '';
      const checked = (target as HTMLInputElement).checked;
      if (pm && code) {
        const next = checked
          ? Array.from(new Set([...pm.selectedPermissions, code]))
          : pm.selectedPermissions.filter((c) => c !== code);
        store.setState({ permModal: { ...pm, selectedPermissions: next } });
      }
      return;
    }
    if (action === 'change-perm-expiry') {
      const pm = store.getState().permModal;
      if (pm) {
        store.setState({
          permModal: { ...pm, expiresOption: (target as HTMLSelectElement).value },
        });
      }
    }
  });

  const unsubInput = delegate(shell.workspaceEl, 'input', '[data-action="admin-search-input"]', (_e, target) => {
    store.setState({ adminSearchKeyword: (target as HTMLInputElement).value });
  });

  const unsubStore = store.subscribe(renderAll);
  renderAll(store.getState());

  return {
    refresh: loader.refreshAll,
    destroy() {
      if (noticeTimer !== null) window.clearTimeout(noticeTimer);
      unsubClick();
      unsubSubmit();
      unsubChange();
      unsubInput();
      unsubStore();
      shell.destroy();
    },
  };
}
