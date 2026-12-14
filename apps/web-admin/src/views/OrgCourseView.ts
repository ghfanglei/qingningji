import {
  QINGNING_UI_TOKENS,
  type OrgCreationRequest,
  type Organization,
} from '@qingning/shared';
import {
  renderAgentWorkbenchSection,
  type AgentChatMessage,
} from '../components/AgentWorkbenchSection';
import { renderCheckinSection } from '../components/CheckinSection';
import { renderCourseSection } from '../components/CourseSection';
import { renderExportSection } from '../components/ExportSection';
import { renderOrgSection } from '../components/OrgSection';
import {
  PERMISSION_PRESETS,
  renderPermissionModal,
} from '../components/PermissionModal';
import { renderRosterSection } from '../components/RosterSection';
import {
  renderTaskSection,
  type TaskStatusFilter,
} from '../components/TaskSection';
import type {
  AiReviewQueueResponse,
  CheckinDeviceItem,
  CheckinSessionDetail,
  CheckinSessionItem,
  CoreApiClient,
  CourseWithOrgs,
  LeaveRequestItem,
  RosterImportPreview,
  RosterImportRow,
  RosterStudentItem,
  ScopeMemberWithGrants,
  TaskDefinitionItem,
  TaskGradingDetail,
  TeacherDailyBrief,
} from '../core/api';
import { delegate, el, mountChildren } from '../core/dom';
import { createStore } from '../core/store';
import {
  buildRosterTemplateXlsx,
  parseRosterRows,
  readRosterXlsx,
} from '../core/xlsxRosterParser';
import { writeXlsx } from '../core/xlsxWriter';

export interface OrgCourseState extends Record<string, unknown> {
  activeTab:
    | 'workbench'
    | 'org-course'
    | 'roster'
    | 'checkin'
    | 'training'
    | 'homework'
    | 'export';
  checkinSubTab: 'sessions' | 'devices' | 'leaves';
  agentBrief: TeacherDailyBrief | null;
  agentMessages: AgentChatMessage[];
  aiQueue: AiReviewQueueResponse | null;
  organizations: Organization[];
  requests: OrgCreationRequest[];
  courses: CourseWithOrgs[];
  rosterRows: RosterImportRow[];
  rosterPreview: RosterImportPreview | null;
  rosterStudents: RosterStudentItem[];
  checkinDevices: CheckinDeviceItem[];
  checkinSessions: CheckinSessionItem[];
  activeCheckinDetail: CheckinSessionDetail | null;
  leaveRequests: LeaveRequestItem[];
  supplementTarget: { sessionId: string; userId: string } | null;
  tasks: TaskDefinitionItem[];
  activeTaskDetail: TaskGradingDetail | null;
  taskStatusFilter: TaskStatusFilter;
  taskReturnTarget: { taskId: string; userId: string } | null;
  taskGradeTarget: { taskId: string; userId: string } | null;
  unbindTargetUserId: string | null;
  permModal: {
    scopeType: 'organization' | 'course';
    scopeId: string;
    scopeName: string;
    members: ScopeMemberWithGrants[];
    selectedMemberId: string | null;
    selectedPermissions: string[];
    expiresOption: string;
  } | null;
  showCreateOrgForm: boolean;
  showCreateCourseForm: boolean;
  loading: boolean;
  errorMessage: string | null;
}

/**
 * 挂载「组织与课程管理」视图：
 * 采用局部区域节点挂载与事件委托，不使用演示数据，空态给出明确引导。
 */
export function mountOrgCourseView(
  container: HTMLElement,
  api: CoreApiClient
): { refresh: () => Promise<void>; destroy: () => void } {
  const store = createStore<OrgCourseState>({
    activeTab: 'workbench',
    checkinSubTab: 'sessions',
    agentBrief: null,
    agentMessages: [],
    aiQueue: null,
    organizations: [],
    requests: [],
    courses: [],
    rosterRows: [],
    rosterPreview: null,
    rosterStudents: [],
    checkinDevices: [],
    checkinSessions: [],
    activeCheckinDetail: null,
    leaveRequests: [],
    supplementTarget: null,
    tasks: [],
    activeTaskDetail: null,
    taskStatusFilter: 'all',
    taskReturnTarget: null,
    taskGradeTarget: null,
    unbindTargetUserId: null,
    permModal: null,
    showCreateOrgForm: false,
    showCreateCourseForm: false,
    loading: false,
    errorMessage: null,
  });

  const tabsContainer = el('div', {
    'data-region': 'tabs',
    style: 'display: flex; gap: 8px; margin-bottom: 20px;',
  });
  const bannerContainer = el('div', { 'data-region': 'banner' });
  const workbenchContainer = el('section', {
    'data-region': 'workbench',
  });
  const orgContainer = el('section', {
    'data-region': 'organizations',
    style: 'margin-bottom: 32px;',
  });
  const courseContainer = el('section', {
    'data-region': 'courses',
  });
  const rosterContainer = el('section', {
    'data-region': 'roster',
  });
  const checkinContainer = el('section', {
    'data-region': 'checkin',
  });
  const taskContainer = el('section', {
    'data-region': 'tasks',
  });
  const exportContainer = el('section', {
    'data-region': 'export',
  });
  const modalContainer = el('div', {
    'data-region': 'modal',
  });

  mountChildren(container, [
    tabsContainer,
    bannerContainer,
    workbenchContainer,
    orgContainer,
    courseContainer,
    rosterContainer,
    checkinContainer,
    taskContainer,
    exportContainer,
    modalContainer,
  ]);

  function renderBanner(state: OrgCourseState) {
    if (!state.errorMessage && !state.loading) {
      mountChildren(bannerContainer, []);
      return;
    }
    const items: HTMLElement[] = [];
    if (state.loading) {
      items.push(
        el(
          'div',
          {
            style: `margin-bottom: 12px; padding: 10px 14px; border-radius: 8px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
          },
          ['正在同步最新数据…']
        )
      );
    }
    if (state.errorMessage) {
      items.push(
        el(
          'div',
          {
            'data-role': 'error-banner',
            style: 'margin-bottom: 12px; padding: 10px 14px; border-radius: 8px; background: #fef2f2; border: 1px solid #fecaca; font-size: 13px; color: #b91c1c; display: flex; justify-content: space-between; align-items: center;',
          },
          [
            state.errorMessage,
            el(
              'button',
              {
                type: 'button',
                'data-action': 'dismiss-error',
                style: 'border: none; background: transparent; color: #b91c1c; cursor: pointer; font-weight: 600;',
              },
              ['关闭']
            ),
          ]
        )
      );
    }
    mountChildren(bannerContainer, items);
  }

  function renderTabs(state: OrgCourseState) {
    const tabBtn = (tab: OrgCourseState['activeTab'], label: string) => {
      const active = state.activeTab === tab;
      return el(
        'button',
        {
          type: 'button',
          'data-action': 'switch-tab',
          'data-tab': tab,
          style: active
            ? `padding: 8px 16px; border-radius: 8px; border: none; background: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; color: #ffffff; font-weight: 600; cursor: pointer;`
            : `padding: 8px 16px; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.textPrimary}; cursor: pointer;`,
        },
        [label]
      );
    };
    mountChildren(tabsContainer, [
      tabBtn('workbench', '青柠助教工作台'),
      tabBtn('org-course', '组织与课程管理'),
      tabBtn('roster', '名册导入与认领管理'),
      tabBtn('checkin', '考勤与设备管理'),
      tabBtn('training', '实训管理'),
      tabBtn('homework', '作业管理'),
      tabBtn('export', '综合 Excel 导出'),
    ]);
  }

  function renderAll(state: OrgCourseState) {
    renderTabs(state);
    renderBanner(state);
    const isWorkbench = state.activeTab === 'workbench';
    const isOrgCourse = state.activeTab === 'org-course';
    const isRoster = state.activeTab === 'roster';
    const isCheckin = state.activeTab === 'checkin';
    const isTask = state.activeTab === 'training' || state.activeTab === 'homework';
    const isExport = state.activeTab === 'export';
    workbenchContainer.style.display = isWorkbench ? 'block' : 'none';
    orgContainer.style.display = isOrgCourse ? 'block' : 'none';
    courseContainer.style.display = isOrgCourse ? 'block' : 'none';
    rosterContainer.style.display = isRoster ? 'block' : 'none';
    checkinContainer.style.display = isCheckin ? 'block' : 'none';
    taskContainer.style.display = isTask ? 'block' : 'none';
    exportContainer.style.display = isExport ? 'block' : 'none';

    if (isWorkbench) {
      renderAgentWorkbenchSection(workbenchContainer, {
        brief: state.agentBrief,
        messages: state.agentMessages,
        loading: state.loading,
      });
    } else if (isOrgCourse) {
      renderOrgSection(orgContainer, {
        organizations: state.organizations,
        requests: state.requests,
        showCreateForm: state.showCreateOrgForm,
        loading: state.loading,
      });
      renderCourseSection(courseContainer, {
        courses: state.courses,
        organizations: state.organizations,
        showCreateForm: state.showCreateCourseForm,
        loading: state.loading,
      });
    } else if (isRoster) {
      renderRosterSection(rosterContainer, {
        preview: state.rosterPreview,
        students: state.rosterStudents,
        unbindTargetUserId: state.unbindTargetUserId,
        loading: state.loading,
      });
    } else if (isCheckin) {
      renderCheckinSection(checkinContainer, {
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
    } else if (isTask) {
      renderTaskSection(taskContainer, {
        category: state.activeTab === 'homework' ? 'homework' : 'training',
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
    } else {
      renderExportSection(exportContainer, {
        courses: state.courses,
        organizations: state.organizations,
        sessions: state.checkinSessions,
        tasks: state.tasks,
        loading: state.loading,
      });
    }

    renderPermissionModal(
      modalContainer,
      state.permModal
        ? {
            ...state.permModal,
            loading: state.loading,
          }
        : null
    );
  }

  const unsubscribe = store.subscribe(renderAll);
  renderAll(store.getState());

  async function refresh() {
    store.setState({ loading: true, errorMessage: null });
    try {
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
      ] = await Promise.all([
        api.listOrganizations(),
        api.listOrgRequests(),
        api.listCourses(),
        api.listRosterStudents().catch(() => [] as RosterStudentItem[]),
        api.listCheckinDevices().catch(() => [] as CheckinDeviceItem[]),
        api.listCheckinSessions().catch(() => [] as CheckinSessionItem[]),
        api.listLeaveRequests().catch(() => [] as LeaveRequestItem[]),
        api.listTasks().catch(() => [] as TaskDefinitionItem[]),
        api.getTeacherDailyBrief().catch(() => null),
      ]);
      store.setState({
        organizations,
        requests,
        courses,
        rosterStudents,
        checkinDevices,
        checkinSessions,
        leaveRequests,
        tasks,
        agentBrief,
        loading: false,
      });
    } catch (err) {
      store.setState({
        loading: false,
        errorMessage: err instanceof Error ? err.message : '加载组织与课程数据失败',
      });
    }
  }

  async function runAction(work: () => Promise<void>) {
    store.setState({ loading: true, errorMessage: null });
    try {
      await work();
      await refresh();
    } catch (err) {
      store.setState({
        loading: false,
        errorMessage: err instanceof Error ? err.message : '操作失败，请重试',
      });
    }
  }

  async function sendAgentMessage(message: string) {
    const userMsgId = `usr_${Date.now()}`;
    store.setState((prev) => ({
      loading: true,
      errorMessage: null,
      agentMessages: [...prev.agentMessages, { id: userMsgId, role: 'user', text: message }],
    }));
    try {
      const reply = await api.sendAgentChat(message);
      store.setState((prev) => ({
        loading: false,
        agentMessages: [
          ...prev.agentMessages,
          {
            id: `ast_${Date.now()}`,
            role: 'assistant',
            text: reply.text,
            qqNoticeText: reply.qqNoticeText,
            card: reply.card,
          },
        ],
      }));
    } catch (err) {
      store.setState({
        loading: false,
        errorMessage: err instanceof Error ? err.message : '助教调用失败',
      });
    }
  }

  const cleanups = [
    delegate(container, 'click', '[data-action="switch-tab"]', (_ev, target) => {
      const raw = target.dataset.tab;
      const tab: OrgCourseState['activeTab'] =
        raw === 'workbench'
          ? 'workbench'
          : raw === 'roster'
            ? 'roster'
            : raw === 'checkin'
              ? 'checkin'
              : raw === 'training'
                ? 'training'
                : raw === 'homework'
                  ? 'homework'
                  : raw === 'export'
                    ? 'export'
                    : 'org-course';
      store.setState({ activeTab: tab });
    }),
    delegate(container, 'click', '[data-action="agent-quick-prompt"]', (_ev, target) => {
      const prompt = target.dataset.prompt ?? '';
      if (!prompt) return;
      void sendAgentMessage(prompt);
    }),
    delegate(container, 'submit', 'form[data-form="agent-chat-submit"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const fd = new FormData(form);
      const message = String(fd.get('message') ?? '').trim();
      if (!message) return;
      form.reset();
      void sendAgentMessage(message);
    }),
    delegate(container, 'submit', 'form[data-form="confirm-agent-draft"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const draftId = form.dataset.draftId ?? '';
      const fd = new FormData(form);
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          const res = await api.confirmAgentDraft({
            draftId,
            overrides: {
              title: String(fd.get('title') ?? ''),
              location: String(fd.get('location') ?? ''),
              onTimeGraceMinutes: Number(fd.get('onTimeGraceMinutes') ?? 10),
            },
          });
          store.setState((prev) => ({
            loading: false,
            agentMessages: [
              ...prev.agentMessages,
              {
                id: `msg_${Date.now()}`,
                role: 'assistant',
                text: '考勤已正式发布！可点击下方按钮一键复制通知发至班级 QQ 群：',
                qqNoticeText: res.qqNoticeText,
              },
            ],
          }));
          await refresh();
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '确认发布失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="copy-qq-notice"]', (_ev, target) => {
      const text = target.dataset.text ?? '';
      if (text && navigator.clipboard) {
        void navigator.clipboard.writeText(text);
        target.textContent = '已复制 QQ 群文案';
      }
    }),
    delegate(container, 'click', '[data-action="start-ai-review"]', (_ev, target) => {
      const taskId = target.dataset.taskId ?? '';
      if (!taskId) return;
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          let job = await api.startBatchAiReview({ taskId });
          while (job.status !== 'completed') {
            job = await api.stepBatchAiReview(job.id);
            const queue = await api.getAiReviewQueue(taskId);
            store.setState({ aiQueue: queue });
          }
          const finalQueue = await api.getAiReviewQueue(taskId);
          store.setState({ aiQueue: finalQueue, loading: false });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : 'AI 初评执行失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="confirm-high-confidence-ai"]', (_ev, target) => {
      const taskId = target.dataset.taskId ?? '';
      const queue = store.getState().aiQueue;
      if (!taskId || !queue) return;
      const items = queue.highConfidence.map((p) => ({
        userId: p.userId,
        rawScore: p.aiSuggestedScore ?? 80,
        feedback: p.aiFeedback,
      }));
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          await api.confirmAiGrades({ taskId, items });
          const [detail, nextQueue] = await Promise.all([
            api.getTaskDetail(taskId),
            api.getAiReviewQueue(taskId),
          ]);
          store.setState({
            activeTaskDetail: detail,
            aiQueue: nextQueue,
            loading: false,
          });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '批量确认入库失败',
          });
        }
      })();
    }),
    delegate(container, 'submit', 'form[data-form="export-five-in-one"]', (ev, target) => {
      ev.preventDefault();
      const fd = new FormData(target as HTMLFormElement);
      const courseId = String(fd.get('courseId') ?? '').trim() || undefined;
      const orgId = String(fd.get('orgId') ?? '').trim() || undefined;
      const checkinSessionIds = fd.getAll('checkinSessionIds').map(String);
      const trainingTaskIds = fd.getAll('trainingTaskIds').map(String);
      const homeworkTaskIds = fd.getAll('homeworkTaskIds').map(String);
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          const { sheets } = await api.exportFiveInOneReport({
            courseId,
            orgId,
            checkinSessionIds,
            trainingTaskIds,
            homeworkTaskIds,
          });
          const bytes = writeXlsx(sheets);
          const blob = new Blob([bytes as BlobPart], {
            type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          });
          const url = URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `青柠集五合一综合报表_${Date.now()}.xlsx`;
          link.click();
          URL.revokeObjectURL(url);
          store.setState({ loading: false });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '导出 Excel 失败',
          });
        }
      })();
    }),
    delegate(container, 'submit', 'form[data-form="create-task"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const category = form.dataset.category === 'homework' ? 'homework' : 'training';
      const fd = new FormData(form);
      const now = Date.now();
      const courseId = String(fd.get('courseId') ?? '').trim() || undefined;
      const orgId = String(fd.get('orgId') ?? '').trim();
      const allowLate = fd.get('allowLate') !== null;
      void runAction(async () => {
        await api.createTask({
          category,
          title: String(fd.get('title') ?? ''),
          rubric: String(fd.get('rubric') ?? ''),
          courseId,
          ...(orgId ? { orgIds: [orgId] } : {}),
          onTimeDeadline: now + 7 * 86_400_000,
          allowLate,
          lateDeadline: now + 10 * 86_400_000,
        });
      });
    }),
    delegate(container, 'click', '[data-action="view-task-detail"]', (_ev, target) => {
      const taskId = target.dataset.taskId ?? '';
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          const detail = await api.getTaskDetail(taskId);
          store.setState({ activeTaskDetail: detail, loading: false });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '加载任务批改台失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="filter-task-participants"]', (_ev, target) => {
      store.setState({
        taskStatusFilter: (target.dataset.filter as TaskStatusFilter) ?? 'all',
      });
    }),
    delegate(container, 'click', '[data-action="open-return-modal"]', (_ev, target) => {
      store.setState({
        taskReturnTarget: {
          taskId: target.dataset.taskId ?? '',
          userId: target.dataset.userId ?? '',
        },
        taskGradeTarget: null,
      });
    }),
    delegate(container, 'click', '[data-action="open-grade-modal"]', (_ev, target) => {
      store.setState({
        taskGradeTarget: {
          taskId: target.dataset.taskId ?? '',
          userId: target.dataset.userId ?? '',
        },
        taskReturnTarget: null,
      });
    }),
    delegate(container, 'click', '[data-action="cancel-task-modal"]', () => {
      store.setState({ taskReturnTarget: null, taskGradeTarget: null });
    }),
    delegate(container, 'submit', 'form[data-form="return-task"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const taskId = form.dataset.taskId ?? '';
      const targetUserId = form.dataset.userId ?? '';
      const fd = new FormData(form);
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          await api.returnTaskSubmission({
            taskId,
            targetUserId,
            preserveOnTimeOnResubmit: fd.get('preserveOnTimeOnResubmit') !== null,
            reason: String(fd.get('reason') ?? ''),
          });
          const detail = await api.getTaskDetail(taskId);
          store.setState({
            activeTaskDetail: detail,
            taskReturnTarget: null,
            loading: false,
          });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '退回修改失败',
          });
        }
      })();
    }),
    delegate(container, 'submit', 'form[data-form="grade-task"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const taskId = form.dataset.taskId ?? '';
      const targetUserId = form.dataset.userId ?? '';
      const fd = new FormData(form);
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          await api.gradeTaskSubmission({
            taskId,
            targetUserId,
            rawScore: Number(fd.get('rawScore')),
            feedback: String(fd.get('feedback') ?? ''),
          });
          const detail = await api.getTaskDetail(taskId);
          store.setState({
            activeTaskDetail: detail,
            taskGradeTarget: null,
            loading: false,
          });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '评分失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="preview-task-file"]', (_ev, target) => {
      const fileId = target.dataset.fileId ?? '';
      if (!fileId) return;
      void (async () => {
        try {
          const res = await api.getTaskFilePreviewUrl(fileId);
          if (res.url) window.open(res.url, '_blank', 'noopener');
        } catch (err) {
          store.setState({
            errorMessage: err instanceof Error ? err.message : '获取附件预览链接失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="switch-checkin-subtab"]', (_ev, target) => {
      const raw = target.dataset.subtab;
      const subTab: OrgCourseState['checkinSubTab'] =
        raw === 'devices' ? 'devices' : raw === 'leaves' ? 'leaves' : 'sessions';
      store.setState({ checkinSubTab: subTab });
    }),
    delegate(container, 'submit', 'form[data-form="register-device"]', (ev, target) => {
      ev.preventDefault();
      const fd = new FormData(target as HTMLFormElement);
      void runAction(async () => {
        await api.registerCheckinDevice({
          name: String(fd.get('name') ?? ''),
          uuid: String(fd.get('uuid') ?? ''),
          major: Number(fd.get('major')),
          minor: Number(fd.get('minor')),
        });
      });
    }),
    delegate(container, 'click', '[data-action="approve-device"]', (_ev, target) => {
      const deviceId = target.dataset.deviceId ?? '';
      void runAction(async () => {
        await api.reviewCheckinDevice({ deviceId, decision: 'approved' });
      });
    }),
    delegate(container, 'click', '[data-action="disable-device"]', (_ev, target) => {
      const deviceId = target.dataset.deviceId ?? '';
      void runAction(async () => {
        await api.disableCheckinDevice({ deviceId, reason: '管理员停用' });
      });
    }),
    delegate(container, 'submit', 'form[data-form="create-checkin-session"]', (ev, target) => {
      ev.preventDefault();
      const fd = new FormData(target as HTMLFormElement);
      const now = Date.now();
      const courseId = String(fd.get('courseId') ?? '').trim() || undefined;
      const orgId = String(fd.get('orgId') ?? '').trim();
      void runAction(async () => {
        await api.createCheckinSession({
          title: String(fd.get('title') ?? ''),
          location: String(fd.get('location') ?? ''),
          deviceId: String(fd.get('deviceId') ?? ''),
          courseId,
          ...(orgId ? { orgIds: [orgId] } : {}),
          startAt: now,
          onTimeDeadline: now + 10 * 60_000,
          endAt: now + 30 * 60_000,
        });
      });
    }),
    delegate(container, 'click', '[data-action="view-checkin-detail"]', (_ev, target) => {
      const sessionId = target.dataset.sessionId ?? '';
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          const detail = await api.getCheckinSessionDetail(sessionId);
          store.setState({ activeCheckinDetail: detail, loading: false });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '加载考勤明细失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="start-supplement"]', (_ev, target) => {
      store.setState({
        supplementTarget: {
          sessionId: target.dataset.sessionId ?? '',
          userId: target.dataset.userId ?? '',
        },
      });
    }),
    delegate(container, 'submit', 'form[data-form="manual-supplement"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const sessionId = form.dataset.sessionId ?? '';
      const targetUserId = form.dataset.userId ?? '';
      const fd = new FormData(form);
      const reason = String(fd.get('reason') ?? '').trim();
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          await api.manualSupplementCheckin({
            sessionId,
            targetUserId,
            status: 'on_time',
            reason,
          });
          const detail = await api.getCheckinSessionDetail(sessionId);
          store.setState({
            activeCheckinDetail: detail,
            supplementTarget: null,
            loading: false,
          });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '人工补签失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="approve-leave"]', (_ev, target) => {
      const leaveRequestId = target.dataset.leaveId ?? '';
      void runAction(async () => {
        await api.reviewLeaveRequest({ leaveRequestId, decision: 'approved' });
      });
    }),
    delegate(container, 'click', '[data-action="reject-leave"]', (_ev, target) => {
      const leaveRequestId = target.dataset.leaveId ?? '';
      void runAction(async () => {
        await api.reviewLeaveRequest({ leaveRequestId, decision: 'rejected' });
      });
    }),
    delegate(container, 'click', '[data-action="download-roster-template"]', () => {
      const blob = buildRosterTemplateXlsx();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = '青柠集名册导入模板.xlsx';
      link.click();
      URL.revokeObjectURL(url);
    }),
    delegate(container, 'change', 'input[data-action="upload-roster-xlsx"]', (_ev, target) => {
      const input = target as HTMLInputElement;
      const file = input.files?.[0];
      if (!file) return;
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          const rawRows = await readRosterXlsx(file);
          const rows = parseRosterRows(rawRows);
          const preview = await api.previewRosterImport(rows);
          store.setState({ rosterRows: rows, rosterPreview: preview, loading: false });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '解析 Excel 名册失败',
          });
        } finally {
          input.value = '';
        }
      })();
    }),
    delegate(container, 'click', '[data-action="clear-roster-preview"]', () => {
      store.setState({ rosterRows: [], rosterPreview: null });
    }),
    delegate(container, 'click', '[data-action="commit-roster-import"]', () => {
      const { rosterRows } = store.getState();
      if (rosterRows.length === 0) return;
      void runAction(async () => {
        await api.commitRosterImport(rosterRows);
        store.setState({ rosterRows: [], rosterPreview: null });
      });
    }),
    delegate(container, 'click', '[data-action="start-unbind-student"]', (_ev, target) => {
      store.setState({ unbindTargetUserId: target.dataset.userId ?? null });
    }),
    delegate(container, 'click', '[data-action="cancel-unbind-student"]', () => {
      store.setState({ unbindTargetUserId: null });
    }),
    delegate(container, 'submit', 'form[data-form="unbind-student"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const userId = form.dataset.userId ?? '';
      const fd = new FormData(form);
      const reason = String(fd.get('reason') ?? '').trim();
      if (!userId || !reason) return;
      void runAction(async () => {
        await api.unbindStudentIdentity({ userId, reason });
        store.setState({ unbindTargetUserId: null });
      });
    }),
    delegate(container, 'click', '[data-action="open-perm-modal"]', (_ev, target) => {
      const scopeType = target.dataset.scopeType === 'course' ? 'course' : 'organization';
      const scopeId = target.dataset.scopeId ?? '';
      const scopeName = target.dataset.scopeName ?? '';
      if (!scopeId) return;
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          const members = await api.listScopeMembers({ scopeType, scopeId });
          store.setState({
            loading: false,
            permModal: {
              scopeType,
              scopeId,
              scopeName,
              members,
              selectedMemberId: members[0]?.userId ?? null,
              selectedPermissions: [],
              expiresOption: 'semester',
            },
          });
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '加载成员列表失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="close-perm-modal"]', () => {
      store.setState({ permModal: null });
    }),
    delegate(container, 'click', '[data-action="select-perm-member"]', (_ev, target) => {
      const userId = target.dataset.userId ?? null;
      store.setState((prev) =>
        prev.permModal ? { permModal: { ...prev.permModal, selectedMemberId: userId } } : {}
      );
    }),
    delegate(container, 'click', '[data-action="apply-perm-preset"]', (_ev, target) => {
      const presetKey = target.dataset.preset ?? '';
      const preset = PERMISSION_PRESETS[presetKey];
      if (!preset) return;
      store.setState((prev) =>
        prev.permModal
          ? { permModal: { ...prev.permModal, selectedPermissions: [...preset.permissions] } }
          : {}
      );
    }),
    delegate(container, 'change', '[data-action="toggle-perm-code"]', (_ev, target) => {
      const checkbox = target as HTMLInputElement;
      const code = checkbox.dataset.code ?? '';
      if (!code) return;
      store.setState((prev) => {
        if (!prev.permModal) return {};
        const set = new Set(prev.permModal.selectedPermissions);
        if (checkbox.checked) set.add(code);
        else set.delete(code);
        return { permModal: { ...prev.permModal, selectedPermissions: [...set] } };
      });
    }),
    delegate(container, 'change', '[data-action="change-perm-expiry"]', (_ev, target) => {
      const select = target as HTMLSelectElement;
      store.setState((prev) =>
        prev.permModal ? { permModal: { ...prev.permModal, expiresOption: select.value } } : {}
      );
    }),
    delegate(container, 'click', '[data-action="submit-perm-grant"]', (_ev, target) => {
      const userId = target.dataset.userId ?? '';
      const modal = store.getState().permModal;
      if (!modal || !userId || modal.selectedPermissions.length === 0) return;

      const now = Date.now();
      const expiresAt =
        modal.expiresOption === '30d'
          ? now + 30 * 86_400_000
          : modal.expiresOption === 'semester'
            ? now + 120 * 86_400_000
            : null;

      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          await api.grantMemberPermissions({
            userId,
            scopeType: modal.scopeType,
            scopeId: modal.scopeId,
            permissions: modal.selectedPermissions,
            expiresAt,
          });
          const members = await api.listScopeMembers({
            scopeType: modal.scopeType,
            scopeId: modal.scopeId,
          });
          store.setState((prev) => ({
            loading: false,
            permModal: prev.permModal
              ? { ...prev.permModal, members, selectedPermissions: [] }
              : null,
          }));
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '授予权限失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="revoke-perm-grant"]', (_ev, target) => {
      const grantId = target.dataset.grantId ?? '';
      const modal = store.getState().permModal;
      if (!modal || !grantId) return;
      void (async () => {
        store.setState({ loading: true, errorMessage: null });
        try {
          await api.revokePermissionGrant({ grantId, reason: '管理员界面一键回收' });
          const members = await api.listScopeMembers({
            scopeType: modal.scopeType,
            scopeId: modal.scopeId,
          });
          store.setState((prev) => ({
            loading: false,
            permModal: prev.permModal ? { ...prev.permModal, members } : null,
          }));
        } catch (err) {
          store.setState({
            loading: false,
            errorMessage: err instanceof Error ? err.message : '回收权限失败',
          });
        }
      })();
    }),
    delegate(container, 'click', '[data-action="dismiss-error"]', () => {
      store.setState({ errorMessage: null });
    }),
    delegate(container, 'click', '[data-action="toggle-create-org"]', () => {
      store.setState((prev) => ({ showCreateOrgForm: !prev.showCreateOrgForm }));
    }),
    delegate(container, 'click', '[data-action="toggle-create-course"]', () => {
      store.setState((prev) => ({ showCreateCourseForm: !prev.showCreateCourseForm }));
    }),
    delegate(container, 'click', '[data-action="toggle-org-status"]', (_ev, target) => {
      const orgId = target.dataset.orgId ?? '';
      const nextStatus = target.dataset.nextStatus === 'active' ? 'active' : 'archived';
      void runAction(async () => {
        await api.updateOrganization({ orgId, status: nextStatus });
      });
    }),
    delegate(container, 'click', '[data-action="approve-org-request"]', (_ev, target) => {
      const requestId = target.dataset.requestId ?? '';
      void runAction(async () => {
        await api.reviewOrgRequest({ requestId, decision: 'approved' });
      });
    }),
    delegate(container, 'click', '[data-action="reject-org-request"]', (_ev, target) => {
      const requestId = target.dataset.requestId ?? '';
      void runAction(async () => {
        await api.reviewOrgRequest({ requestId, decision: 'rejected' });
      });
    }),
    delegate(container, 'click', '[data-action="archive-course"]', (_ev, target) => {
      const courseId = target.dataset.courseId ?? '';
      void runAction(async () => {
        await api.archiveCourse({ courseId, reason: '教师结课归档' });
      });
    }),
    delegate(container, 'click', '[data-action="unbind-course-org"]', (_ev, target) => {
      const courseId = target.dataset.courseId ?? '';
      const orgId = target.dataset.orgId ?? '';
      void runAction(async () => {
        await api.unbindCourseOrg({ courseId, orgId });
      });
    }),
    delegate(container, 'submit', 'form[data-form="create-org"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const fd = new FormData(form);
      void runAction(async () => {
        await api.createOrganization({
          name: String(fd.get('name') ?? ''),
          category: String(fd.get('category') ?? ''),
          qqGroupId: String(fd.get('qqGroupId') ?? ''),
          description: String(fd.get('description') ?? ''),
        });
        store.setState({ showCreateOrgForm: false });
      });
    }),
    delegate(container, 'submit', 'form[data-form="create-course"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const fd = new FormData(form);
      const orgIds = fd.getAll('orgIds').map(String);
      void runAction(async () => {
        await api.createCourse({
          name: String(fd.get('name') ?? ''),
          semester: String(fd.get('semester') ?? ''),
          description: String(fd.get('description') ?? ''),
          orgIds,
        });
        store.setState({ showCreateCourseForm: false });
      });
    }),
    delegate(container, 'submit', 'form[data-form="bind-course-org"]', (ev, target) => {
      ev.preventDefault();
      const form = target as HTMLFormElement;
      const courseId = form.dataset.courseId ?? '';
      const fd = new FormData(form);
      const orgId = String(fd.get('orgId') ?? '');
      if (!courseId || !orgId) return;
      void runAction(async () => {
        await api.bindCourseOrg({ courseId, orgId });
      });
    }),
  ];

  return {
    refresh,
    destroy() {
      unsubscribe();
      for (const cleanup of cleanups) {
        cleanup();
      }
    },
  };
}
