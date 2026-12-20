import type { TaskStatusFilter } from '../../components/TaskSection';
import type { HandlerContext } from './adminHandlers';

export interface TeachingHandlerContext extends HandlerContext {
  loadAiQueueForTask: (taskId: string) => Promise<void>;
  onSwitchTab: (tab: string) => void;
}

export async function handleTeachingClick(
  ctx: TeachingHandlerContext,
  action: string,
  target: HTMLElement
): Promise<boolean> {
  const { api, store, loadAiQueueForTask, notify, setError } = ctx;

  if (action === 'switch-tab') {
    const next = target.dataset.tab;
    if (next) ctx.onSwitchTab(next);
    return true;
  }

  if (action === 'switch-task-category') {
    const cat = target.dataset.category === 'homework' ? 'homework' : 'training';
    store.setState({ taskCategory: cat, activeTaskDetail: null });
    return true;
  }

  if (action === 'student-task-tab') {
    const cat = target.dataset.category === 'homework' ? 'homework' : 'training';
    store.setState({ studentTaskTab: cat });
    return true;
  }

  if (action === 'open-student-submit') {
    const taskId = target.dataset.taskId ?? '';
    const task = store.getState().studentTasks.find((t) => t.id === taskId) ?? null;
    store.setState({ studentSubmitTask: task });
    return true;
  }

  if (action === 'close-student-submit') {
    store.setState({ studentSubmitTask: null });
    return true;
  }

  if (action === 'view-task-detail') {
    const taskId = target.dataset.taskId ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      const [detail, queue] = await Promise.all([
        api.getTaskDetail(taskId),
        api.getAiReviewQueue(taskId).catch(() => null),
      ]);
      store.setState({
        activeTaskDetail: detail,
        aiQueue: queue,
        selectedReviewTaskId: taskId,
        loading: false,
      });
    } catch (err) {
      setError(err, '加载任务详情失败');
    }
    return true;
  }

  if (action === 'close-task-detail') {
    store.setState({ activeTaskDetail: null, taskReturnTarget: null, taskGradeTarget: null });
    return true;
  }

  if (action === 'filter-task-status') {
    store.setState({ taskStatusFilter: (target.dataset.filter ?? 'all') as TaskStatusFilter });
    return true;
  }

  if (action === 'open-task-return') {
    store.setState({
      taskReturnTarget: { taskId: target.dataset.taskId ?? '', userId: target.dataset.userId ?? '' },
      taskGradeTarget: null,
    });
    return true;
  }

  if (action === 'open-task-grade') {
    store.setState({
      taskGradeTarget: { taskId: target.dataset.taskId ?? '', userId: target.dataset.userId ?? '' },
      taskReturnTarget: null,
    });
    return true;
  }

  if (action === 'cancel-task-action') {
    store.setState({ taskReturnTarget: null, taskGradeTarget: null });
    return true;
  }

  if (action === 'start-ai-review') {
    const taskId = target.dataset.taskId ?? '';
    if (!taskId) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      const job = await api.startBatchAiReview({ taskId });
      await api.stepBatchAiReview(job.id);
      await loadAiQueueForTask(taskId);
      if (store.getState().activeTaskDetail?.task.id === taskId) {
        const detail = await api.getTaskDetail(taskId);
        store.setState({ activeTaskDetail: detail });
      }
      store.setState({ loading: false });
      notify('待复核成绩已生成');
    } catch (err) {
      setError(err, '生成预评失败');
    }
    return true;
  }

  if (action === 'confirm-ai-high') {
    const taskId = target.dataset.taskId ?? '';
    const queue = store.getState().aiQueue;
    if (!taskId || !queue || queue.highConfidence.length === 0) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.confirmAiGrades({
        taskId,
        items: queue.highConfidence.map((p) => ({
          userId: p.userId,
          rawScore: p.aiSuggestedScore ?? 85,
          feedback: p.aiFeedback,
        })),
      });
      await loadAiQueueForTask(taskId);
      if (store.getState().activeTaskDetail?.task.id === taskId) {
        const detail = await api.getTaskDetail(taskId);
        store.setState({ activeTaskDetail: detail });
      }
      store.setState({ loading: false });
      notify('建议通过成绩已发布');
    } catch (err) {
      setError(err, '批量发布失败');
    }
    return true;
  }

  if (action === 'agent-quick-prompt') {
    const prompt = target.dataset.prompt ?? '';
    if (prompt) await sendAgentMessage(ctx, prompt);
    return true;
  }

  if (action === 'copy-qq-notice') {
    const text = target.dataset.text ?? '';
    if (text && navigator.clipboard) {
      await navigator.clipboard.writeText(text).catch(() => undefined);
      notify('群通知已复制');
    }
    return true;
  }

  return false;
}

async function sendAgentMessage(ctx: TeachingHandlerContext, text: string): Promise<void> {
  const { api, store, setError } = ctx;
  const userMsg = { id: `u_${Date.now()}`, role: 'user' as const, text };
  store.setState((prev) => ({
    loading: true,
    errorMessage: null,
    agentMessages: [...prev.agentMessages, userMsg],
  }));
  try {
    const reply = await api.sendAgentChat(text);
    store.setState((prev) => ({
      loading: false,
      agentMessages: [
        ...prev.agentMessages,
        {
          id: `a_${Date.now()}`,
          role: 'assistant' as const,
          text: reply.text,
          qqNoticeText: reply.qqNoticeText,
          card: reply.card,
        },
      ],
    }));
  } catch (err) {
    setError(err, '助教响应失败');
  }
}

export async function handleTeachingSubmit(
  ctx: TeachingHandlerContext,
  formName: string,
  form: HTMLFormElement
): Promise<boolean> {
  const { api, store, refreshAll, notify, setError } = ctx;
  const fd = new FormData(form);

  if (formName === 'create-task') {
    const category = form.dataset.category === 'homework' ? 'homework' : 'training';
    try {
      store.setState({ loading: true, errorMessage: null });
      const dueHours = Math.max(1, Number(fd.get('dueHours') ?? 48));
      const allowLate = fd.get('allowLate') !== null;
      const onTimeDeadline = Date.now() + dueHours * 3600_000;
      const orgId = String(fd.get('orgId') ?? '').trim();
      await api.createTask({
        category,
        title: String(fd.get('title') ?? '').trim(),
        courseId: String(fd.get('courseId') ?? '').trim() || undefined,
        orgIds: orgId ? [orgId] : undefined,
        onTimeDeadline,
        allowLate,
        lateDeadline: allowLate ? onTimeDeadline + 48 * 3600_000 : undefined,
      });
      form.reset();
      await refreshAll();
      notify(category === 'training' ? '实训已发布' : '作业已发布');
    } catch (err) {
      setError(err, '发布任务失败');
    }
    return true;
  }

  if (formName === 'submit-task-return') {
    const taskId = form.dataset.taskId ?? '';
    const targetUserId = form.dataset.userId ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.returnTaskSubmission({
        taskId,
        targetUserId,
        preserveOnTimeOnResubmit: fd.get('preserveOnTime') !== null,
        reason: String(fd.get('reason') ?? '').trim(),
      });
      const detail = await api.getTaskDetail(taskId);
      store.setState({ activeTaskDetail: detail, taskReturnTarget: null, loading: false });
      notify('已退回修改');
    } catch (err) {
      setError(err, '退回失败');
    }
    return true;
  }

  if (formName === 'submit-task-grade') {
    const taskId = form.dataset.taskId ?? '';
    const targetUserId = form.dataset.userId ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.gradeTaskSubmission({
        taskId,
        targetUserId,
        rawScore: Number(fd.get('rawScore')),
        feedback: String(fd.get('feedback') ?? '').trim() || undefined,
      });
      const detail = await api.getTaskDetail(taskId);
      store.setState({ activeTaskDetail: detail, taskGradeTarget: null, loading: false });
      notify('成绩已发布');
    } catch (err) {
      setError(err, '评分失败');
    }
    return true;
  }

  if (formName === 'student-task-submit') {
    const taskId = form.dataset.taskId ?? '';
    const textContent = String(fd.get('textContent') ?? '').trim();
    const linkUrl = String(fd.get('linkUrl') ?? '').trim();
    if (!textContent && !linkUrl) {
      setError(new Error('请填写提交内容或链接'), '请填写提交内容或链接');
      return true;
    }
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.submitTaskWork({
        taskId,
        textContent: textContent || undefined,
        linkUrl: linkUrl || undefined,
        idempotencyKey: `web_${taskId}_${Date.now()}`,
      });
      store.setState({ studentSubmitTask: null });
      await refreshAll();
      notify('提交成功');
    } catch (err) {
      setError(err, '提交失败');
    }
    return true;
  }

  if (formName === 'agent-chat-submit') {
    const message = String(fd.get('message') ?? '').trim();
    if (message) {
      form.reset();
      await sendAgentMessage(ctx, message);
    }
    return true;
  }

  if (formName === 'publish-review-queue') {
    const taskId = form.dataset.taskId ?? '';
    const userIds = fd.getAll('userId').map(String).filter(Boolean);
    if (!taskId || userIds.length === 0) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      const items = userIds.map((uid) => ({
        userId: uid,
        rawScore: Number(fd.get(`score_${uid}`) ?? 85),
        feedback: String(fd.get(`feedback_${uid}`) ?? '').trim() || undefined,
      }));
      await api.confirmAiGrades({ taskId, items });
      await ctx.loadAiQueueForTask(taskId);
      if (store.getState().activeTaskDetail?.task.id === taskId) {
        const detail = await api.getTaskDetail(taskId);
        store.setState({ activeTaskDetail: detail });
      }
      store.setState({ loading: false });
      notify('成绩已批量发布');
    } catch (err) {
      setError(err, '批量发布失败');
    }
    return true;
  }

  if (formName === 'confirm-agent-draft') {
    const draftId = form.dataset.draftId ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      const res = await api.confirmAgentDraft({
        draftId,
        overrides: {
          title: String(fd.get('title') ?? '').trim(),
          location: String(fd.get('location') ?? '').trim(),
          onTimeGraceMinutes: Number(fd.get('onTimeGraceMinutes') ?? 10),
        },
      });
      store.setState((prev) => ({
        loading: false,
        agentMessages: [
          ...prev.agentMessages,
          {
            id: `a_${Date.now()}`,
            role: 'assistant' as const,
            text: '考勤已发布，群通知已生成。',
            qqNoticeText: res.qqNoticeText,
          },
        ],
      }));
      notify('考勤已发布');
    } catch (err) {
      setError(err, '发起考勤失败');
    }
    return true;
  }

  return false;
}
