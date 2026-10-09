import { legalNotice } from './legal.js';
import { newestFirst } from './recent-order.js';
import { taskWorkspaceLabels } from './task-workspace-label.js';
import { apiCommand } from './services/api.js';
import { beginOperation } from './operation-feedback.js';
import { chinaTime, deadlineState, memberTaskStatus } from './task-deadline.js';
import type { AccountIdentity } from './AccessApp.js';
import { webSessionFromResponse } from './services/auth.js';

type MineTask = { taskId: string; createdAt?: string; name: string; description?: string; guidance?: string; status: string; dueAt?: string; lateDueAt?: string; allowLate?: boolean; score?: number; memberVisibleFeedback?: string; content?: string; link?: string; attachmentFileIds?: string[]; attachmentFileNames?: string[]; fileTypes?: string; maxFileSizeMb?: number };
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
let statusWatch: AbortController | undefined;
const statusKey = (identity: AccountIdentity) => JSON.stringify({
  roles: (identity.organizations ?? []).map((item) => [item.id, item.role, item.permissions]),
  applications: (identity.accountApplications ?? []).map((item) => [item.organizationId, item.status]),
});

async function fileBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const chunks: string[] = [];
  for (let index = 0; index < bytes.length; index += 32768) chunks.push(String.fromCharCode(...bytes.subarray(index, index + 32768)));
  return btoa(chunks.join(''));
}

export function renderAccountHome(root: HTMLDivElement, identity: AccountIdentity): void {
  statusWatch?.abort();
  const watch = new AbortController();
  statusWatch = watch;
  const profiles = identity.memberOrganizations ?? [];
  const applications = identity.accountApplications ?? [];
  const pending = applications.some((item) => item.status === 'pending');
  const latestApplicationStatus = applications[0]?.status;
  const accountName = identity.displayName?.trim() || profiles[0]?.memberName || '微信用户';
  const managerRole = identity.organizations?.find((item) => item.role === 'super_admin')?.role ?? identity.organizations?.find((item) => item.role === 'admin')?.role;
  const roleText = managerRole === 'super_admin' ? '超级管理员' : managerRole === 'admin' ? '管理员' : pending ? '管理员申请待审核' : latestApplicationStatus === 'rejected' ? '管理员申请未通过' : latestApplicationStatus === 'revoked' ? '管理员授权已撤销' : latestApplicationStatus === 'approved' ? '管理员授权未生效' : '普通账号';
  const permissionText = managerRole ? '可管理人员与任务，也可提交分配给自己人员身份的任务。' : pending ? '申请待超级管理员审核；管理功能暂不可用。' : latestApplicationStatus === 'rejected' ? '上次管理员申请未通过，可重新申请。' : latestApplicationStatus === 'revoked' ? '管理员授权已撤销，可重新申请。' : latestApplicationStatus === 'approved' ? '申请已通过，但当前没有生效中的管理员授权，请联系超级管理员。' : '可查看自己的任务与考勤。';
  const workspaces = profiles.flatMap((organization) => (organization.memberWorkspaces ?? []).filter((item) => item.id).map((item) => ({ ...item, organizationName: organization.name })));
  const workspaceLabels = taskWorkspaceLabels(workspaces);
  const identityList = profiles.length ? profiles.map((item) => `<p>${esc(item.name)} · ${esc(item.memberName)} · ${esc(item.memberNo)}</p>`).join('')
    : managerRole === 'super_admin' ? '<p>超级管理员权限已开通，无需认领人员身份。</p>' : '<p>尚未认领人员身份</p>';
  const claimAction = managerRole === 'super_admin' && !profiles.length
    ? '<button type="button" id="account-claim">关联人员身份（仅用于个人任务）</button>'
    : `<button type="button" id="account-claim">${profiles.length ? '认领其他身份' : '认领身份'}</button>`;
  const emptyTaskText = managerRole === 'super_admin' ? '暂无分配给此账号的个人任务；管理功能可直接使用。' : '请先认领名册中的人员身份；若名册没有你的信息，请在人员管理中添加。';

  root.innerHTML = `<main class="access-shell account-home">
    <header class="access-top"><img src="./assets/logo-qingningji-v1.png" alt=""/><strong>青柠集</strong>
      ${managerRole ? '<a class="secondary account-manage-link" href="#/tasks" title="返回管理员任务管理">管理后台</a>' : ''}<details class="account-menu"><summary aria-label="查看当前账号与权限"><span class="account-header-avatar" aria-hidden="true">${esc(accountName.slice(0, 1))}</span><span class="account-summary"><b>${esc(accountName)}</b><small>${esc(roleText)}</small></span><span aria-hidden="true">⌄</span></summary>
        <div class="account-popover"><p class="account-popover-label">当前微信账号</p><strong>${esc(accountName)}</strong><div class="account-popover-section"><b>人员身份</b>${identityList}${claimAction}</div><div class="account-popover-section"><b>账号权限</b><p>${esc(roleText)} · ${esc(permissionText)}</p>${managerRole ? '<a href="#/tasks">进入管理后台</a>' : `<button type="button" id="account-apply">${pending ? '查看申请' : '申请管理员'}</button>`}<button type="button" id="account-refresh-status" title="重新读取当前账号的管理员申请与授权状态">刷新权限状态</button></div><button type="button" id="account-logout">退出登录</button></div>
      </details>
    </header>
    <section class="access-content"><p class="eyebrow">我的工作</p><h1>任务与考勤</h1><p class="access-lead">查看任务要求，并在网页端提交文件。</p>
      <section class="access-card account-task-card"><div class="account-section-head"><div><h2>我的任务</h2><p>查看不同管理空间分配给你的任务。</p></div>${workspaces.length > 1 ? `<label class="field">任务所属管理空间<select id="account-workspace">${workspaces.map((item, index) => `<option value="${index}">${esc(workspaceLabels[index])}</option>`).join('')}</select></label>` : workspaces.length === 1 ? `<div class="field"><span>任务所属管理空间</span><strong>${esc(workspaceLabels[0])}</strong></div>` : ''}</div><div id="account-tasks" role="status" aria-live="polite">${workspaces.length ? '正在读取任务…' : emptyTaskText}</div></section>
      <p class="account-home-hint">现场考勤仍在青柠集小程序完成。</p>
    </section><footer class="access-legal">${legalNotice}</footer>
  </main>`;

  const tasksNode = root.querySelector<HTMLElement>('#account-tasks')!;
  const page = root.querySelector<HTMLElement>('.account-home')!;
  let checkingStatus = false;
  async function refreshStatus() {
    if (checkingStatus || watch.signal.aborted || location.hash !== '#/my' || !root.contains(page)) return;
    checkingStatus = true;
    try {
      const latest = await apiCommand('auth/me', {}) as AccountIdentity;
      if (watch.signal.aborted || location.hash !== '#/my' || !root.contains(page) || latest.userId !== identity.userId) return;
      if (statusKey(latest) !== statusKey(identity)) {
        const session = webSessionFromResponse(latest);
        if (session) sessionStorage.setItem('qingning-web-session', JSON.stringify(session));
        else sessionStorage.removeItem('qingning-web-session');
        renderAccountHome(root, latest);
      }
    } catch { /* Keep the last confirmed status until the service is reachable again. */ }
    finally { checkingStatus = false; }
  }
  const timer = window.setInterval(() => { if (!document.hidden) void refreshStatus(); }, pending ? 15000 : 30000);
  watch.signal.addEventListener('abort', () => window.clearInterval(timer), { once: true });
  window.addEventListener('focus', () => { void refreshStatus(); }, { signal: watch.signal });
  window.addEventListener('hashchange', () => { if (location.hash !== '#/my') watch.abort(); }, { signal: watch.signal });
  root.querySelector<HTMLButtonElement>('#account-refresh-status')!.addEventListener('click', async (event) => {
    const finish = beginOperation('正在读取账号权限…', event.currentTarget as HTMLButtonElement);
    try { await refreshStatus(); } finally { finish(); }
  });
  let generation = 0;
  function openTask(task: MineTask, memberProfileId: string) {
    const deadline = deadlineState(task);
    const canSubmit = (task.status === 'not_submitted' || task.status === 'returned') && deadline !== 'closed';
    const modal = document.createElement('div');
    modal.className = 'modal-backdrop';
    modal.innerHTML = `<section class="modal-card member-task-modal" role="dialog" aria-modal="true" aria-labelledby="member-task-title"><div class="modal-head"><h2 id="member-task-title">${esc(task.name)}</h2><button type="button" class="icon-button" data-close aria-label="关闭任务详情">×</button></div><p class="member-task-deadline">准时截止：${esc(chinaTime(task.dueAt))}${task.allowLate && task.lateDueAt ? `<br/>延期截止：${esc(chinaTime(task.lateDueAt))}` : ''}</p>${task.description ? `<p class="member-task-copy">${esc(task.description)}</p>` : ''}${task.guidance ? `<p class="member-task-guidance">${esc(task.guidance)}</p>` : ''}${task.attachmentFileIds?.length ? `<div class="member-task-attachments"><b>任务附件</b>${task.attachmentFileIds.map((id, index) => `<button type="button" data-attachment="${index}">${esc(task.attachmentFileNames?.[index] || `附件 ${index + 1}`)}</button>`).join('')}</div>` : ''}${task.content || task.link || task.memberVisibleFeedback ? `<div class="member-task-previous"><b>已有提交与反馈</b>${task.content ? `<p>${esc(task.content)}</p>` : ''}${task.link ? `<p>${esc(task.link)}</p>` : ''}${task.memberVisibleFeedback ? `<p>教师反馈：${esc(task.memberVisibleFeedback)}</p>` : ''}</div>` : ''}${canSubmit ? `<form id="member-task-form"><label class="field"><span>提交说明（可选）</span><textarea name="content" maxlength="10000" placeholder="简要说明提交内容"></textarea></label><label class="field"><span>链接（可选）</span><input name="link" type="url" placeholder="https://"/></label><label class="field"><span>选择文件（单个不超过 ${Math.min(task.maxFileSizeMb || 5, 5)} MB）</span><input name="file" type="file" accept=".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.png,.jpg,.jpeg,.zip,.txt"/></label><p class="member-task-error" role="alert" hidden></p><div class="modal-actions"><button type="button" class="secondary" data-close>取消</button><button type="submit" class="primary">提交任务</button></div></form>` : `<p class="member-task-closed">${esc(memberTaskStatus(task))}，当前不能提交。</p>`}</section>`;
    root.append(modal);
    modal.querySelectorAll<HTMLButtonElement>('[data-close]').forEach((button) => button.addEventListener('click', () => modal.remove()));
    modal.addEventListener('click', (event) => { if (event.target === modal) modal.remove(); });
    modal.querySelectorAll<HTMLButtonElement>('[data-attachment]').forEach((button) => button.addEventListener('click', async () => {
      const index = Number(button.dataset.attachment);
      const fileId = task.attachmentFileIds?.[index];
      if (!fileId) return;
      const finish = beginOperation('正在获取任务附件…', button);
      try {
        const result = await apiCommand('task.member-file-url', { memberProfileId, taskId: task.taskId, fileId }) as { url: string };
        if (!result.url) throw new Error('附件暂时无法下载。');
        const link = document.createElement('a'); link.href = result.url; link.download = task.attachmentFileNames?.[index] || '任务附件'; link.click();
      } catch (error) { let note = modal.querySelector<HTMLElement>('.member-task-download-error'); if (!note) { note = document.createElement('p'); note.className = 'member-task-download-error'; modal.querySelector<HTMLElement>('.member-task-attachments')?.append(note); } note.hidden = false; note.textContent = error instanceof Error ? error.message : '附件暂时无法下载。'; }
      finally { finish(); }
    }));
    modal.querySelector<HTMLFormElement>('#member-task-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const fields = new FormData(form);
      const content = String(fields.get('content') ?? '').trim();
      const link = String(fields.get('link') ?? '').trim();
      const file = fields.get('file') as File | null;
      const chosenFile = file?.size ? file : null;
      const errorNode = form.querySelector<HTMLElement>('.member-task-error')!;
      if (!content && !link && !chosenFile) { errorNode.hidden = false; errorNode.textContent = '请填写内容、链接或选择文件。'; return; }
      if (chosenFile && chosenFile.size > Math.min(task.maxFileSizeMb || 5, 5) * 1024 * 1024) { errorNode.hidden = false; errorNode.textContent = '文件超过此任务的上传大小限制。'; return; }
      const finish = beginOperation('正在上传并提交任务…', form.querySelector<HTMLButtonElement>('button[type="submit"]')!);
      errorNode.hidden = true;
      try {
        const upload = chosenFile ? await apiCommand('task.member-upload', { memberProfileId, taskId: task.taskId, name: chosenFile.name, base64: await fileBase64(chosenFile) }) as { uploadId: string } : undefined;
        await apiCommand('task.member-submit', { memberProfileId, taskId: task.taskId, content, link, ...(upload ? { uploadId: upload.uploadId } : {}) });
        modal.remove();
        const selectedIndex = Number(root.querySelector<HTMLSelectElement>('#account-workspace')?.value ?? 0);
        await loadTasks(selectedIndex);
      } catch (error) { errorNode.hidden = false; errorNode.textContent = error instanceof Error ? error.message : '任务提交失败，请重试。'; }
      finally { finish(); }
    });
  }
  async function loadTasks(index: number) {
    const selected = workspaces[index];
    if (!selected) return;
    const current = ++generation;
    tasksNode.textContent = '正在读取任务…';
    try {
      const tasks = await apiCommand('task.mine', { memberProfileId: selected.id }) as MineTask[];
      if (current !== generation) return;
      tasksNode.innerHTML = tasks.length ? newestFirst(tasks, (item) => item.createdAt, (item) => item.dueAt).map((item) => {
        const windowState = deadlineState(item);
        const status = memberTaskStatus(item);
        const canSubmit = (item.status === 'not_submitted' || item.status === 'returned') && windowState !== 'closed';
        return `<article class="account-task"><div><strong>${esc(item.name)}</strong><small>准时截止：${esc(chinaTime(item.dueAt))}${item.allowLate && item.lateDueAt ? ` · 延期截止：${esc(chinaTime(item.lateDueAt))}` : ''}</small></div><div class="account-task-state"><span class="${windowState === 'closed' && item.status === 'not_submitted' ? 'is-closed' : ''}">${esc(status)}${typeof item.score === 'number' ? ` · ${item.score} 分` : ''}</span><button type="button" class="secondary" data-task-open="${esc(item.taskId)}">${canSubmit ? '提交任务' : '查看任务'}</button></div></article>`;
      }).join('') : '<p>当前身份暂无任务。</p>';
      tasksNode.querySelectorAll<HTMLButtonElement>('[data-task-open]').forEach((button) => button.addEventListener('click', () => { const task = tasks.find((item) => item.taskId === button.dataset.taskOpen); if (task) openTask(task, selected.id); }));
    } catch (error) { if (current === generation) tasksNode.textContent = error instanceof Error ? error.message : '任务暂时无法读取，请刷新后重试。'; }
  }
  if (workspaces.length) void loadTasks(0);
  root.querySelector<HTMLSelectElement>('#account-workspace')?.addEventListener('change', (event) => void loadTasks(Number((event.currentTarget as HTMLSelectElement).value)));
  root.querySelector<HTMLButtonElement>('#account-claim')?.addEventListener('click', () => { location.hash = managerRole === 'super_admin' ? '/claim-personal' : '/claim'; location.reload(); });
  root.querySelector<HTMLButtonElement>('#account-apply')?.addEventListener('click', () => { location.hash = '/apply'; location.reload(); });
  root.querySelector<HTMLButtonElement>('#account-logout')!.addEventListener('click', async () => { await apiCommand('auth/logout', {}); sessionStorage.removeItem('qingning-web-session'); location.hash = '/my'; location.reload(); });
}
