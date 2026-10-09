import { accountPanel, bindAccountPanel } from './account-panel.js';
import { feedbackHtml } from './feedback.js';
import { newestFirst } from './recent-order.js';
import { applyButtonHints } from './button-hints.js';
import { beginOperation } from './operation-feedback.js';
import { apiCommand } from './services/api.js';
import { createMemberWorkspaceGateway, type ManagedMember } from './services/member-workspace.js';
import { createTaskWorkspaceGateway } from './services/task-workspace.js';
import { createTaskReport, type ReportSubmission } from './task-report.js';
import { matchesTaskStatus, type TaskStatusFilter } from './task-status-filter.js';
import type { WebSession } from './services/auth.js';

type Task = { id: string; createdAt?: string; name: string; description?: string; guidance?: string; dueAt: string; lateDueAt?: string; allowLate: boolean; onTimeCoefficient?: number; lateCoefficient?: number; participantIds: string[]; targetGroups?: string[]; groupParticipantIds?: Record<string, string[]>; attachmentFileIds?: string[]; attachmentFileNames?: string[] };
type Submission = ReportSubmission & { content: string; fileIds: string[]; version: number; status: 'submitted' | 'late' | 'returned' | 'reviewed'; submittedAt: string };
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
const dateText = (value?: string) => value ? new Date(value).toLocaleString('zh-CN') : '未设置';
const safeLink = (value: string) => { try { const url = new URL(value); return /^https?:$/.test(url.protocol) ? url.href : ''; } catch { return ''; } };
const fileBase64 = (file: File) => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result).split(',')[1] ?? ''); reader.onerror = () => reject(new Error('附件读取失败，请重试。')); reader.readAsDataURL(file); });

export function renderTaskApp(root: HTMLDivElement) {
  const account = JSON.parse(sessionStorage.getItem('qingning-web-session') || 'null') as WebSession | null;
  if (!account?.hasWebAccess || !account.organizationId || !account.managerId) throw new Error('Web login is required.');
  const signedIn = account;
  const scope = { organizationId: account.organizationId, managerId: account.managerId };
  const membersGateway = createMemberWorkspaceGateway();
  const gateway = createTaskWorkspaceGateway((command, input) => apiCommand(command, { organizationId: scope.organizationId, ...input }));
  let members: ManagedMember[] = [];
  let activeMembers: ManagedMember[] = [];
  let tasks: Task[] = [];
  let submissions: Submission[] = [];
  let loading = true;
  let saving = false;
  let creating = false;
  let reviewing: Submission | undefined;
  let previewing: Submission | undefined;
  let deleting: Task | undefined;
  let returning: Submission | undefined;
  let statusFilter: TaskStatusFilter = 'all';
  let selectedTaskId = '';
  let listMode: 'current' | 'history' = 'current';
  let error = '';
  let notice = '';
  const hints = {
    '#task-logout': '退出当前管理账号并返回扫码登录页', '#new-task': '选择群组、截止时间与附件，发布真实任务',
    '#task-current': '查看仍在提交时段内的任务', '#task-history': '查看提交时间已结束的往期任务',
    '[data-task-open]': '展开任务的群组统计和成员提交明细', '[data-review]': '填写原始分，系统按提交时段计算最终分',
    '[data-file-id]': '下载此任务或提交的附件', '#close-task': '关闭发布任务窗口', '#cancel-task': '取消发布任务',
    '#close-review': '关闭评分窗口', '#cancel-review': '取消本次评分', '[data-submission-preview]': '预览这名成员提交的材料', '[data-preview-file-id]': '在当前页面预览附件', '[data-task-delete]': '删除没有提交记录的任务', '[data-task-filter]': '按提交状态筛选当前任务的成员', '[data-return]': '写指导并退回给成员修改',
    '#task-form button[type="submit"]': '上传附件并将任务发布给所选群组', '#review-form button[type="submit"]': '保存最终分和反馈', '#ai-suggest': '根据任务要求生成这份提交材料的评分建议，保存前可修改', '#return-form button[type="submit"]': '将提交退回成员并发送修改建议', '#confirm-delete': '确认删除没有提交记录的任务', '#cancel-delete': '取消删除任务',
  };
  const isHistory = (task: Task) => new Date(task.lateDueAt || task.dueAt).getTime() < Date.now();
  const attachmentName = (id: string, fallback: string) => { try { return decodeURIComponent(id.split("?")[0].split("/").pop() || fallback).replace(/^(?:\d+|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})-/, ""); } catch { return fallback; } };
  const attachmentsHtml = (ids: string[] = [], names: string[] = []) => ids.length ? `<div class="task-attachments">${ids.map((id, i) => `<button class="text-button" type="button" data-preview-file-id="${esc(id)}" data-file-name="${esc(names[i] || attachmentName(id, `文件 ${i + 1}`))}">预览：${esc(names[i] || attachmentName(id, `文件 ${i + 1}`))}</button><button class="text-button" type="button" data-file-id="${esc(id)}" data-file-name="${esc(names[i] || attachmentName(id, `文件 ${i + 1}`))}">下载</button>`).join('')}</div>` : '';

  function submissionSummary(item: Submission) {
    const details = [
      item.content ? `<div class="task-person-evidence"><span class="task-person-evidence-label">提交说明</span>${esc(item.content)}</div>` : '',
      item.link && safeLink(item.link) ? `<div class="task-person-evidence"><span class="task-person-evidence-label">提交链接</span><a href="${esc(safeLink(item.link))}" target="_blank" rel="noopener noreferrer">查看链接</a></div>` : '',
      item.fileIds?.length ? `<div class="task-person-evidence"><span class="task-person-evidence-label">提交附件</span>${attachmentsHtml(item.fileIds)}</div>` : '',
      item.memberVisibleFeedback ? `<div class="task-person-evidence"><span class="task-person-evidence-label">评分反馈</span>${esc(item.memberVisibleFeedback)}</div>` : '',
    ].filter(Boolean);
    return details.length ? `<div class="task-person-submission">${details.join('')}</div>` : '';
  }

  function taskDetail(task: Task) {
    const report = createTaskReport(task, members, submissions);
    const filteredGroups = report.groups.map((group) => ({ ...group, people: newestFirst(group.people.filter(({ submission }) => matchesTaskStatus(submission, statusFilter)), ({ submission }) => submission?.submittedAt) })).filter((group) => group.people.length);
    return `<div class="task-detail"><div class="task-detail-actions"><button class="text-button danger" type="button" data-task-delete="${esc(task.id)}">删除任务</button></div><div class="task-meta"><span>提交截止：${esc(dateText(task.dueAt))}</span><span>延期截止：${task.lateDueAt ? esc(dateText(task.lateDueAt)) : task.allowLate ? '未设置' : '不允许延期'}</span><span>评分系数：准时 ${task.onTimeCoefficient ?? 1} · 延期 ${task.lateCoefficient ?? 1}</span></div>${task.description ? `<p class="task-description">${esc(task.description)}</p>` : ''}${attachmentsHtml(task.attachmentFileIds, task.attachmentFileNames)}<div class="task-totals"><span>参与 ${report.overall.total}</span><span>未提交 ${report.overall.missing}</span><span>准时 ${report.overall.onTime}</span><span>延期 ${report.overall.late}</span><span>已评分 ${report.overall.reviewed}</span></div>${`<div class="task-status-filters">${([ ["all", "全部"], ["submitted", "已交"], ["missing", "未交"], ["late", "延期"], ["awaiting_review", "待评价"], ["reviewed", "已评价"], ["returned", "已退回"] ] as const).map(([value, label]) => `<button type="button" data-task-filter="${value}" class="${statusFilter === value ? "active" : ""}">${label}</button>`).join("")}</div>`}${filteredGroups.length ? filteredGroups.map((group) => `<section class="task-group"><h3>${esc(group.name)} <small>${group.stats.total} 人 · 未提交 ${group.stats.missing} · 准时 ${group.stats.onTime} · 延期 ${group.stats.late}</small></h3><div class="task-person-table"><div class="task-person-row task-person-head"><span>人员</span><span>提交情况</span><span>提交时间</span><span>最终分</span><span>操作</span></div>${group.people.map(({ member, submission }) => { const item = submission as Submission | undefined; const status = !item ? '未提交' : item.status === 'returned' ? '已退回' : item.status === 'reviewed' ? (item.late ? '延期 · 已评分' : '准时 · 已评分') : item.late ? '延期 · 待评分' : '准时 · 待评分'; return `<div class="task-person-row"><span><strong>${esc(member.name)}</strong><small>${esc(member.memberNo ?? '')}</small></span><span>${status}${item ? `<small>第 ${item.version} 次提交</small>` : ''}</span><span>${item ? esc(dateText(item.submittedAt)) : '—'}</span><span>${item?.score === undefined ? '—' : `${item.score} 分${item.rawScore !== undefined ? `<small>原始 ${item.rawScore} × ${item.scoreCoefficient ?? 1}</small>` : ''}`}</span><span>${item ? `<button class="text-button" type="button" data-submission-preview="${esc(item.id)}">查看提交</button>` : ''}${item && (item.status === 'submitted' || item.status === 'late' || item.status === 'reviewed') ? `<button class="text-button" type="button" data-review="${esc(item.id)}">评分与指导</button>` : ''}${item && (item.status === 'submitted' || item.status === 'late') ? `<button class="text-button" type="button" data-return="${esc(item.id)}">指导修改</button>` : ''}</span>${item ? submissionSummary(item) : ''}</div>`; }).join('')}</div></section>`).join('') : `<p class="empty-inline">当前筛选没有人员。</p>`}</div>`;
  }

  function submissionEvidence(submission: Submission) {
    return `<div class="submission-evidence"><p>第 ${submission.version} 次提交 · ${esc(dateText(submission.submittedAt))} · ${submission.late ? '延期' : '准时'}</p>${submission.content ? `<p class="submission-content">${esc(submission.content)}</p>` : '<p class="helper">未填写文字说明</p>'}${submission.link && safeLink(submission.link) ? `<a href="${esc(safeLink(submission.link))}" target="_blank" rel="noopener noreferrer">查看提交链接</a>` : ''}${attachmentsHtml(submission.fileIds)}${submission.memberVisibleFeedback ? `<p>已有反馈：${esc(submission.memberVisibleFeedback)}</p>` : ''}<div class="file-preview-body" aria-live="polite"></div></div>`;
  }

  function render() {
    const groups = [...new Set(activeMembers.flatMap((member) => member.groups))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const visible = newestFirst(tasks.filter((task) => isHistory(task) === (listMode === 'history')), (task) => task.createdAt, (task) => task.dueAt);
    const currentCount = tasks.filter((task) => !isHistory(task)).length;
    const historyCount = tasks.length - currentCount;
    const form = creating ? `<div class="modal-backdrop"><form class="modal-card task-create-modal" id="task-form"><div class="modal-head"><h2>发布任务</h2><button class="icon-button" type="button" id="close-task">×</button></div><label class="field"><span>任务名称</span><input name="name" required maxlength="100" placeholder="例如：提交阶段报告"/></label><label class="field"><span>任务说明</span><textarea name="description" rows="3" placeholder="说明任务内容、提交要求和评分依据"></textarea></label><fieldset class="task-group-picker"><legend>选择一个或多个群组</legend>${groups.map((group) => `<label><input type="checkbox" name="groups" value="${esc(group)}"/>${esc(group)} <small>${activeMembers.filter((member) => member.groups.includes(group)).length} 人</small></label>`).join('')}</fieldset><label class="field"><span>任务附件（可多选，单个不超过 5 MB）</span><input name="attachments" type="file" multiple accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.zip"/></label><div class="task-form-grid"><label class="field"><span>准时提交截止</span><input name="dueAt" type="datetime-local" required/></label><label class="field"><span>延期提交截止</span><input name="lateDueAt" type="datetime-local"/></label><label class="field"><span>准时评分系数</span><input name="onTimeCoefficient" type="number" min="0" max="1" step="0.01" value="1" required/></label><label class="field"><span>延期评分系数</span><input name="lateCoefficient" type="number" min="0" max="1" step="0.01" value="0.8" required/></label></div><p class="helper">留空延期截止时间表示截止后不能提交。最终分 = 原始分 × 对应时段系数。</p><p class="task-form-error feedback feedback--error" role="alert" hidden></p><div class="modal-actions"><button class="secondary" type="button" id="cancel-task">取消</button><button class="primary" type="submit">发布任务</button></div></form></div>` : '';
    const taskForReview = reviewing ? tasks.find((task) => task.id === reviewing?.taskId) : undefined;
    const coefficient = reviewing?.late ? taskForReview?.lateCoefficient ?? 1 : taskForReview?.onTimeCoefficient ?? 1;
    const previewMember = previewing ? members.find((member) => member.id === previewing?.memberProfileId) : undefined;
    const previewModal = previewing ? `<div class="modal-backdrop"><div class="modal-card submission-modal"><div class="modal-head"><h2>提交预览 · ${esc(previewMember?.name ?? '成员')}</h2><button class="icon-button" type="button" id="close-preview">×</button></div>${submissionEvidence(previewing)}<div class="modal-actions"><button class="secondary" type="button" id="cancel-preview">关闭</button>${previewing.status !== 'returned' ? `<button class="primary" type="button" id="preview-to-review">评分与指导</button>` : ''}</div></div></div>` : '';
    const deleteModal = deleting ? `<div class="modal-backdrop"><div class="modal-card"><div class="modal-head"><h2>删除任务</h2></div><p>确定删除“${esc(deleting.name)}”吗？已有提交记录的任务不能删除。</p><p class="task-form-error feedback feedback--error" role="alert" hidden></p><div class="modal-actions"><button class="secondary" type="button" id="cancel-delete">取消</button><button class="primary danger-button" type="button" id="confirm-delete">确认删除</button></div></div></div>` : '';
    const returnModal = returning ? `<div class="modal-backdrop"><form class="modal-card" id="return-form"><div class="modal-head"><h2>指导修改</h2><button class="icon-button" type="button" id="close-return">×</button></div><label class="field"><span>给提交人的修改建议</span><textarea name="feedback" rows="4" required></textarea></label><p class="task-form-error feedback feedback--error" role="alert" hidden></p><div class="modal-actions"><button class="secondary" type="button" id="cancel-return">取消</button><button class="primary" type="submit">退回并发送指导</button></div></form></div>` : '';
    const reviewMember = reviewing ? members.find((member) => member.id === reviewing?.memberProfileId) : undefined;
    const reviewModal = reviewing ? `<div class="modal-backdrop"><form class="modal-card submission-modal" id="review-form"><div class="modal-head"><h2>评分与指导 · ${esc(reviewMember?.name ?? '成员')}</h2><button class="icon-button" type="button" id="close-review">×</button></div>${submissionEvidence(reviewing)}<p>提交时段系数：${coefficient}</p><button class="secondary" type="button" id="ai-suggest">AI 评价建议</button><p class="helper">点击后，会把任务要求和这份提交材料的文字提交给已配置的 AI 服务；建议分数与评语由你核对后保存。</p><p class="ai-reasoning helper" hidden></p><label class="field"><span>原始分（0–100）</span><input name="score" type="number" min="0" max="100" step="0.01" value="${reviewing.rawScore ?? ''}" required/></label><p class="helper">最终分自动计算：原始分 × ${coefficient}。AI 建议须人工核对。</p><label class="field"><span>给提交人的评价或指导</span><textarea name="feedback" rows="3" required>${esc(reviewing.memberVisibleFeedback ?? '')}</textarea></label><p class="task-form-error feedback feedback--error" role="alert" hidden></p><div class="modal-actions"><button class="secondary" type="button" id="cancel-review">取消</button><button class="primary" type="submit">保存评分与指导</button></div></form></div>` : '';
    root.innerHTML = `<main class="person-shell"><aside class="person-side"><a class="brand brand-link" href="#/members" data-brand-logout title="退出登录并返回扫码登录页"><img src="./assets/logo-qingningji-v1.png" alt=""/><strong>青柠集</strong></a><p class="product">任务与考勤管理</p><nav><a href="#/members">人员管理</a><a class="active" href="#/tasks">任务管理</a><a href="#/checkin">签到</a><a href="#/export">数据导出</a>${signedIn.role === "super_admin" ? `<a href="#/applications">管理员申请</a>` : ""}<a href="#/my">我的任务</a></nav>${accountPanel(signedIn)}</aside><section class="person-main"><header class="person-head"><div><p>任务管理</p><h1>任务与提交</h1><span>向学生或员工发布任务，收集报告与资料，查看提交情况并评分。</span></div><button class="primary" id="new-task" type="button" ${loading || error || !groups.length ? 'disabled' : ''}>发布任务</button></header>${error ? feedbackHtml(error, 'error') : ''}${notice ? feedbackHtml(notice, 'success') : ''}<div class="task-tabs"><button id="task-current" class="${listMode === 'current' ? 'active' : ''}" type="button">进行中（${currentCount}）</button><button id="task-history" class="${listMode === 'history' ? 'active' : ''}" type="button">往期任务（${historyCount}）</button></div><section class="person-list task-list">${loading ? feedbackHtml('正在读取任务与人员…') : error ? '' : visible.length ? visible.map((task) => { const report = createTaskReport(task, members, submissions); return `<article class="task-row"><button class="task-row-toggle" type="button" data-task-open="${esc(task.id)}" aria-expanded="${selectedTaskId === task.id}"><span><strong>${esc(task.name)}</strong><small>${esc((task.targetGroups ?? []).join('、') || '全部参与人员')} · ${task.participantIds.length} 人</small></span><span>未提交 ${report.overall.missing} · 待评分 ${report.overall.onTime + report.overall.late - report.overall.reviewed}<small>截止 ${esc(dateText(task.dueAt))}</small></span><b>${selectedTaskId === task.id ? '收起' : '查看详情'}</b></button>${selectedTaskId === task.id ? taskDetail(task) : ''}</article>`; }).join('') : feedbackHtml(listMode === 'history' ? '暂无往期任务。' : '暂无进行中的任务。点击“发布任务”开始。')}</section></section>${form}${reviewModal}${previewModal}${deleteModal}${returnModal}</main>`;
    applyButtonHints(root, hints);
    bindAccountPanel(root, signedIn);
    root.querySelector<HTMLButtonElement>('#new-task')?.addEventListener('click', () => { creating = true; error = ''; notice = ''; render(); });
    for (const [selector, mode] of [['#task-current', 'current'], ['#task-history', 'history']] as const) root.querySelector<HTMLButtonElement>(selector)?.addEventListener('click', () => { listMode = mode; selectedTaskId = ''; render(); });
    root.querySelectorAll<HTMLButtonElement>('[data-task-open]').forEach((button) => button.addEventListener('click', () => { selectedTaskId = selectedTaskId === button.dataset.taskOpen ? '' : button.dataset.taskOpen ?? ''; render(); }));
    root.querySelectorAll<HTMLButtonElement>('[data-task-filter]').forEach((button) => button.addEventListener('click', () => { statusFilter = button.dataset.taskFilter as TaskStatusFilter; render(); }));
    root.querySelectorAll<HTMLButtonElement>('[data-submission-preview]').forEach((button) => button.addEventListener('click', () => { previewing = submissions.find((item) => item.id === button.dataset.submissionPreview); render(); }));
    root.querySelectorAll<HTMLButtonElement>('[data-task-delete]').forEach((button) => button.addEventListener('click', () => { deleting = tasks.find((task) => task.id === button.dataset.taskDelete); render(); }));
    root.querySelectorAll<HTMLButtonElement>('[data-return]').forEach((button) => button.addEventListener('click', () => { returning = submissions.find((item) => item.id === button.dataset.return); render(); }));
    root.querySelectorAll<HTMLButtonElement>('[data-review]').forEach((button) => button.addEventListener('click', () => { reviewing = submissions.find((item) => item.id === button.dataset.review); render(); }));
    root.querySelectorAll<HTMLButtonElement>('[data-preview-file-id]').forEach((button) => button.addEventListener('click', async (event) => {
      const existing = button.closest('.submission-modal')?.querySelector<HTMLElement>('.file-preview-body');
      const target = existing ?? document.createElement('div');
      if (!existing) { target.className = 'file-preview-body'; button.closest('.task-attachments')?.after(target); }
      const finish = beginOperation('正在预览附件…', event.currentTarget as HTMLButtonElement);
      target.textContent = '正在读取附件…';
      try {
        const result = await gateway.previewFile(button.dataset.previewFileId ?? '');
        if (result.kind === 'text') target.innerHTML = `<h4>${esc(button.dataset.fileName)}</h4><pre>${esc(result.text || '文档中没有可提取的文字。')}</pre>`;
        else if (result.kind === 'pdf' && safeLink(result.url ?? '')) target.innerHTML = `<iframe title="${esc(button.dataset.fileName)}" src="${esc(result.url)}"></iframe>`;
        else if (result.kind === 'image' && safeLink(result.url ?? '')) target.innerHTML = `<img alt="${esc(button.dataset.fileName)}" src="${esc(result.url)}"/>`;
        else target.textContent = '此格式暂不支持在线预览，请下载查看。';
      } catch (cause) { target.textContent = cause instanceof Error ? cause.message : '预览失败，请重试。'; }
      finally { finish(); }
    }));
    root.querySelector<HTMLButtonElement>('#ai-suggest')?.addEventListener('click', async (event) => {
      if (!reviewing) return;
      const form = root.querySelector<HTMLFormElement>('#review-form')!;
      const box = form.querySelector<HTMLElement>('.task-form-error')!;
      const finish = beginOperation('AI 正在分析提交材料…', event.currentTarget as HTMLButtonElement);
      try {
        const suggestion = await gateway.suggestReview(reviewing.id);
        form.querySelector<HTMLInputElement>('input[name="score"]')!.value = String(suggestion.score);
        form.querySelector<HTMLTextAreaElement>('textarea[name="feedback"]')!.value = suggestion.feedback;
        const rationale = form.querySelector<HTMLElement>('.ai-reasoning')!;
        rationale.textContent = `AI 评分依据：${suggestion.reasoning || '请人工核对后保存。'}`;
        rationale.hidden = false;
        box.hidden = true;
      } catch (cause) { box.textContent = cause instanceof Error ? cause.message : 'AI 评价暂不可用。'; box.hidden = false; }
      finally { finish(); }
    });
    root.querySelectorAll<HTMLButtonElement>('[data-file-id]').forEach((button) => button.addEventListener('click', async (event) => { const finish = beginOperation('正在获取附件地址…', event.currentTarget as HTMLButtonElement); try { const result = await gateway.fileUrl(button.dataset.fileId ?? ''); if (!result.url || !safeLink(result.url)) throw new Error('附件地址不可用，请重试。'); const frame = document.createElement('iframe'); frame.hidden = true; frame.setAttribute('aria-hidden', 'true'); document.body.append(frame); frame.src = result.url; window.setTimeout(() => frame.remove(), 60000); } catch (cause) { error = cause instanceof Error ? cause.message : '附件暂时无法打开。'; render(); } finally { finish(); } }));
    root.querySelector<HTMLButtonElement>('#close-task')?.addEventListener('click', () => { creating = false; render(); });
    root.querySelector<HTMLButtonElement>('#cancel-task')?.addEventListener('click', () => { creating = false; render(); });
    for (const selector of ['#close-preview', '#cancel-preview']) root.querySelector<HTMLButtonElement>(selector)?.addEventListener('click', () => { previewing = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#preview-to-review')?.addEventListener('click', () => { reviewing = previewing; previewing = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#cancel-delete')?.addEventListener('click', () => { deleting = undefined; render(); });
    for (const selector of ['#close-return', '#cancel-return']) root.querySelector<HTMLButtonElement>(selector)?.addEventListener('click', () => { returning = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#close-review')?.addEventListener('click', () => { reviewing = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#cancel-review')?.addEventListener('click', () => { reviewing = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#confirm-delete')?.addEventListener('click', async (event) => { if (!deleting || saving) return; const task = deleting; const finish = beginOperation('正在删除任务…', event.currentTarget as HTMLButtonElement); saving = true; try { await gateway.delete(task.id); const readback = await gateway.list() as Task[]; if (readback.some((item) => item.id === task.id)) throw new Error('删除读回核对未通过，请刷新查看。'); tasks = readback; deleting = undefined; selectedTaskId = ''; notice = '任务已删除。'; error = ''; } catch (cause) { const box = root.querySelector<HTMLElement>('.task-form-error'); if (box) { box.textContent = cause instanceof Error ? cause.message : '删除失败，请重试。'; box.hidden = false; } } finally { saving = false; finish(); if (!deleting) render(); } });
    root.querySelector<HTMLFormElement>('#return-form')?.addEventListener('submit', async (event) => { event.preventDefault(); if (!returning || saving) return; const form = event.currentTarget as HTMLFormElement; const feedback = String(new FormData(form).get('feedback') ?? '').trim(); const box = form.querySelector<HTMLElement>('.task-form-error')!; if (!feedback) { box.textContent = '请填写修改建议。'; box.hidden = false; return; } const current = returning; const finish = beginOperation('正在发送指导…', form.querySelector<HTMLButtonElement>('button[type=\"submit\"]')!); saving = true; try { await gateway.returnForRework(current.id, feedback); const readback = await gateway.listSubmissions() as Submission[]; if (readback.find((item) => item.id === current.id)?.status !== 'returned') throw new Error('退回读回核对未通过，请重试。'); submissions = readback; returning = undefined; notice = '已退回并发送修改建议。'; error = ''; } catch (cause) { box.textContent = cause instanceof Error ? cause.message : '退回失败，请重试。'; box.hidden = false; } finally { saving = false; finish(); if (!returning) render(); } });
    root.querySelector<HTMLFormElement>('#review-form')?.addEventListener('submit', async (event) => { event.preventDefault(); if (!reviewing || saving) return; const form = event.currentTarget as HTMLFormElement; const data = new FormData(form); const score = Number(data.get('score')); const feedback = String(data.get('feedback') ?? '').trim(); const box = form.querySelector<HTMLElement>('.task-form-error')!; const showError = (message: string) => { box.textContent = message; box.hidden = false; }; if (!Number.isFinite(score) || score < 0 || score > 100 || !feedback) { showError('请填写 0–100 分及反馈。'); return; } const current = reviewing; const finish = beginOperation('正在保存评分并核对结果…', form.querySelector<HTMLButtonElement>('button[type="submit"]')!); saving = true; try { await gateway.review(current.id, score, feedback); const readback = await gateway.listSubmissions() as Submission[]; const saved = readback.find((item) => item.id === current.id); if (!saved || saved.status !== 'reviewed') throw new Error('评分读回核对未通过，请刷新查看。'); submissions = readback; reviewing = undefined; notice = `评分已保存，最终分 ${saved.score}。`; error = ''; } catch (cause) { showError(cause instanceof Error ? cause.message : '评分失败，请重试。'); } finally { saving = false; finish(); if (!reviewing) render(); } });
    root.querySelector<HTMLFormElement>('#task-form')?.addEventListener('submit', async (event) => {
      event.preventDefault(); if (saving) return;
      const form = event.currentTarget as HTMLFormElement; const data = new FormData(form);
      const showError = (message: string) => { const box = form.querySelector<HTMLElement>('.task-form-error')!; box.textContent = message; box.hidden = false; };
      const targetGroups = data.getAll('groups').map(String);
      const groupParticipantIds = Object.fromEntries(targetGroups.map((name) => [name, activeMembers.filter((member) => member.groups.includes(name)).map((member) => member.id)]));
      const participantIds = [...new Set(Object.values(groupParticipantIds).flat())];
      const dueAt = new Date(String(data.get('dueAt') ?? ''));
      const lateRaw = String(data.get('lateDueAt') ?? ''); const lateDueAt = lateRaw ? new Date(lateRaw) : undefined;
      const onTimeCoefficient = Number(data.get('onTimeCoefficient')); const lateCoefficient = Number(data.get('lateCoefficient'));
      const files = Array.from(form.querySelector<HTMLInputElement>('input[name="attachments"]')?.files ?? []);
      if (!participantIds.length) { showError('请至少选择一个有人员的群组。'); return; }
      if (!Number.isFinite(dueAt.getTime()) || dueAt.getTime() <= Date.now()) { showError('准时提交截止时间需晚于现在。'); return; }
      if (lateDueAt && (!Number.isFinite(lateDueAt.getTime()) || lateDueAt <= dueAt)) { showError('延期截止时间需晚于准时截止时间。'); return; }
      if ([onTimeCoefficient, lateCoefficient].some((value) => !Number.isFinite(value) || value < 0 || value > 1)) { showError('评分系数应在 0 到 1 之间。'); return; }
      if (files.length > 5 || files.some((file) => file.size > 5 * 1024 * 1024)) { showError('最多上传 5 个附件，单个不能超过 5 MB。'); return; }
      const name = String(data.get('name') ?? '').trim(); if (!name) { showError('请填写任务名称。'); return; }
      const id = `task-${crypto.randomUUID()}`; const finish = beginOperation('正在上传附件并发布任务…', form.querySelector<HTMLButtonElement>('button[type="submit"]')!); saving = true;
      try { const uploaded = [] as Array<{ fileId: string; name: string }>; for (const file of files) uploaded.push(await gateway.upload(file.name, await fileBase64(file))); await gateway.create({ id, name, description: String(data.get('description') ?? '').trim(), dueAt: dueAt.toISOString(), ...(lateDueAt ? { lateDueAt: lateDueAt.toISOString() } : {}), allowLate: Boolean(lateDueAt), onTimeCoefficient, lateCoefficient, targetGroups, groupParticipantIds, participantIds, attachmentFileIds: uploaded.map((file) => file.fileId), attachmentFileNames: uploaded.map((file) => file.name), fileTypes: '不限制', maxFileSizeMb: 20 }); const readback = await gateway.list() as Task[]; const saved = readback.find((item) => item.id === id); if (!saved || saved.participantIds.length !== participantIds.length || (saved.attachmentFileIds?.length ?? 0) !== uploaded.length) throw new Error('任务读回核对未通过，请刷新查看。'); tasks = readback; creating = false; selectedTaskId = id; listMode = 'current'; error = ''; notice = `任务已发布给 ${participantIds.length} 名人员。`; } catch (cause) { showError(cause instanceof Error ? cause.message : '发布失败，请重试。'); } finally { saving = false; finish(); if (!creating) render(); }
    });
  }

  async function load() {
    render();
    const results = await Promise.allSettled([membersGateway.load(scope), membersGateway.listArchivedMembers(scope), gateway.list(), gateway.listSubmissions()]);
    const labels = ['在册人员', '已归档人员', '任务列表', '任务提交'];
    const failed = results.findIndex((result) => result.status === 'rejected');
    if (failed >= 0) {
      const cause = (results[failed] as PromiseRejectedResult).reason;
      error = `${labels[failed]}读取失败：${cause instanceof Error ? cause.message : '请刷新重试。'}`;
    } else {
      const [workspace, archived, taskList, submissionList] = results.map((result) => (result as PromiseFulfilledResult<unknown>).value) as [Awaited<ReturnType<typeof membersGateway.load>>, ManagedMember[], Task[], Submission[]];
      activeMembers = workspace.members; members = [...workspace.members, ...archived]; tasks = taskList; submissions = submissionList; error = '';
    }
    loading = false; render();
  }
  void load();
}
