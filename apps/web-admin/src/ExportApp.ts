import { accountPanel, bindAccountPanel } from './account-panel.js';
import { feedbackHtml } from './feedback.js';
import { newestFirst } from './recent-order.js';
import { beginOperation } from './operation-feedback.js';
import { buildReportSheets, type ExportRoster, type ExportSession, type ExportTask } from './report-export.js';
import { apiCommand } from './services/api.js';
import type { WebSession } from './services/auth.js';
import { createMemberWorkspaceGateway, type ManagedMember } from './services/member-workspace.js';
import { createTaskWorkspaceGateway } from './services/task-workspace.js';
import type { ReportSubmission } from './task-report.js';
import { writeXlsx } from './xlsx-writer.js';

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char]!));
const dateText = (value: string) => Number.isFinite(Date.parse(value)) ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '';
const errorText = (error: unknown) => error instanceof Error ? error.message : '读取失败，请稍后重试。';

export function renderExportApp(root: HTMLDivElement) {
  const session = JSON.parse(sessionStorage.getItem('qingning-web-session') || 'null') as WebSession | null;
  if (!session?.hasWebAccess || !session.organizationId || !session.managerId) throw new Error('Web login is required.');
  const scope = { organizationId: session.organizationId, managerId: session.managerId };
  const membersGateway = createMemberWorkspaceGateway();
  const tasksGateway = createTaskWorkspaceGateway((command, input) => apiCommand(command, { organizationId: scope.organizationId, ...input }));
  let members: ManagedMember[] = [], tasks: ExportTask[] = [], sessions: ExportSession[] = [];
  let loading = true, exporting = false, error = '', notice = '';
  let preparedUrl = '', preparedFilename = '';
  const clearPrepared = () => { if (preparedUrl) URL.revokeObjectURL(preparedUrl); preparedUrl = ''; preparedFilename = ''; };
  window.addEventListener('beforeunload', clearPrepared, { once: true });
  const chosenGroups = new Set<string>(), chosenTasks = new Set<string>(), chosenSessions = new Set<string>();
  const groups = () => [...new Set([...members.flatMap((member) => member.groups), ...tasks.flatMap((task) => task.targetGroups ?? []), ...sessions.flatMap((item) => item.groupNames)])].filter(Boolean).sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const matchesTask = (task: ExportTask) => {
    const names = task.targetGroups?.length ? task.targetGroups : Object.keys(task.groupParticipantIds ?? {});
    return names.some((name) => chosenGroups.has(name)) || (!names.length && task.participantIds.some((id) => members.some((member) => member.id === id && member.groups.some((name) => chosenGroups.has(name)))));
  };
  const visibleTasks = () => newestFirst(tasks.filter(matchesTask), (task) => task.createdAt, (task) => task.dueAt);
  const visibleSessions = () => newestFirst(sessions.filter((item) => item.groupNames.some((name) => chosenGroups.has(name))), (item) => item.createdAt, (item) => item.startsAt);
  const choiceList = (kind: 'groups' | 'tasks' | 'sessions') => {
    const items = kind === 'groups' ? groups().map((name) => ({ id: name, title: name, meta: `${members.filter((member) => member.groups.includes(name)).length} 名在册或已归档人员` })) : kind === 'tasks' ? visibleTasks().map((task) => ({ id: task.id, title: task.name, meta: `截止 ${dateText(task.dueAt)}` })) : visibleSessions().map((item) => ({ id: item.id, title: item.name, meta: `${dateText(item.startsAt)} · ${item.groupNames.join('、')}` }));
    const selected = kind === 'groups' ? chosenGroups : kind === 'tasks' ? chosenTasks : chosenSessions;
    return items.length ? items.map((item) => `<label class="export-option"><input type="checkbox" data-export-kind="${kind}" value="${esc(item.id)}" ${selected.has(item.id) ? 'checked' : ''}/><span><strong>${esc(item.title)}</strong><small>${esc(item.meta)}</small></span></label>`).join('') : `<p class="export-empty">${kind === 'groups' ? '暂无群组，请先建立人员群组。' : chosenGroups.size ? '所选群组暂无对应记录。' : '先选择群组。'}</p>`;
  };
  function render() {
    if (location.hash !== '#/export') return;
    root.innerHTML = `<main class="person-shell export-page"><aside class="person-side"><a class="brand brand-link" href="#/members" data-brand-logout title="退出登录并返回扫码登录页"><img src="./assets/logo-qingningji-v1.png" alt=""/><strong>青柠集</strong></a><p class="product">任务与考勤管理</p><nav><a href="#/members">人员管理</a><a href="#/tasks">任务管理</a><a href="#/checkin">签到</a><a class="active" href="#/export">数据导出</a>${session!.role === 'super_admin' ? '<a href="#/applications">管理员申请</a>' : ''}<a href="#/my">我的任务</a></nav>${accountPanel(session!)}</aside><section class="person-main"><header class="person-head"><div><p>数据管理</p><h1>数据导出</h1><span>选择群组、文档任务和签到任务，下载逐人汇总与明细。</span></div></header>${error ? feedbackHtml(error, 'error') : ''}${notice ? feedbackHtml(notice, 'success') : ''}${preparedUrl ? `<p class="export-ready"><span>文件已生成。如浏览器未自动保存，可在此下载：</span><a href="${esc(preparedUrl)}" download="${esc(preparedFilename)}">下载已生成的 Excel</a></p>` : ''}${loading ? feedbackHtml('正在读取群组、任务和签到记录…') : `<div class="export-grid"><section class="export-panel"><div class="export-panel-head"><div><b>01 · 群组</b><small>可多选 · 已选 ${chosenGroups.size}</small></div><button type="button" data-export-all="groups">${chosenGroups.size && chosenGroups.size === groups().length ? '清空' : '全选'}</button></div><div class="export-options">${choiceList('groups')}</div></section><section class="export-panel"><div class="export-panel-head"><div><b>02 · 文档任务</b><small>可多选 · 已选 ${chosenTasks.size}</small></div><button type="button" data-export-all="tasks" ${!visibleTasks().length ? 'disabled' : ''}>${chosenTasks.size && chosenTasks.size === visibleTasks().length ? '清空' : '全选'}</button></div><div class="export-options">${choiceList('tasks')}</div></section><section class="export-panel"><div class="export-panel-head"><div><b>03 · 签到任务</b><small>可多选 · 已选 ${chosenSessions.size}</small></div><button type="button" data-export-all="sessions" ${!visibleSessions().length ? 'disabled' : ''}>${chosenSessions.size && chosenSessions.size === visibleSessions().length ? '清空' : '全选'}</button></div><div class="export-options">${choiceList('sessions')}</div></section></div><div class="export-action"><div><strong>导出范围</strong><p>${chosenGroups.size} 个群组 · ${chosenTasks.size} 次文档任务 · ${chosenSessions.size} 次签到</p><small>Excel 包含逐人汇总、任务明细、签到明细和统计说明。只读取当前账号有权管理的数据。</small></div><button type="button" class="primary" id="export-download" ${exporting || !chosenGroups.size || !(chosenTasks.size || chosenSessions.size) ? 'disabled' : ''}>导出 Excel</button></div>`}</section></main>`;
    bindAccountPanel(root, session!);
    root.querySelectorAll<HTMLInputElement>('[data-export-kind]').forEach((input) => input.addEventListener('change', () => {
      const set = input.dataset.exportKind === 'groups' ? chosenGroups : input.dataset.exportKind === 'tasks' ? chosenTasks : chosenSessions;
      input.checked ? set.add(input.value) : set.delete(input.value);
      if (input.dataset.exportKind === 'groups') { for (const id of [...chosenTasks]) if (!visibleTasks().some((task) => task.id === id)) chosenTasks.delete(id); for (const id of [...chosenSessions]) if (!visibleSessions().some((item) => item.id === id)) chosenSessions.delete(id); }
      clearPrepared(); error = ''; notice = ''; render();
    }));
    root.querySelectorAll<HTMLButtonElement>('[data-export-all]').forEach((button) => button.addEventListener('click', () => {
      const kind = button.dataset.exportAll;
      const set = kind === 'groups' ? chosenGroups : kind === 'tasks' ? chosenTasks : chosenSessions;
      const ids = kind === 'groups' ? groups() : kind === 'tasks' ? visibleTasks().map((task) => task.id) : visibleSessions().map((item) => item.id);
      const clear = ids.every((id) => set.has(id));
      ids.forEach((id) => clear ? set.delete(id) : set.add(id));
      if (kind === 'groups') { for (const id of [...chosenTasks]) if (!visibleTasks().some((task) => task.id === id)) chosenTasks.delete(id); for (const id of [...chosenSessions]) if (!visibleSessions().some((item) => item.id === id)) chosenSessions.delete(id); }
      clearPrepared(); error = ''; notice = ''; render();
    }));
    root.querySelector<HTMLButtonElement>('#export-download')?.addEventListener('click', async (event) => {
      if (exporting) return;
      exporting = true;
      const finish = beginOperation('正在读取最新记录并生成 Excel…', event.currentTarget as HTMLElement);
      try {
        const selectedTasks = tasks.filter((task) => chosenTasks.has(task.id));
        const selectedSessions = sessions.filter((item) => chosenSessions.has(item.id));
        const submissions = selectedTasks.length ? await tasksGateway.listSubmissions() as ReportSubmission[] : [];
        const rosters: ExportRoster[] = [];
        for (let i = 0; i < selectedSessions.length; i += 4) {
          const batch = selectedSessions.slice(i, i + 4);
          const values = await Promise.all(batch.map((item) => apiCommand('checkin.session-roster', { ...scope, sessionId: item.id }) as Promise<ExportRoster>));
          rosters.push(...values);
        }
        const sheets = buildReportSheets({ groups: [...chosenGroups], members, tasks: selectedTasks, submissions, rosters });
        const bytes = writeXlsx(sheets);
        const blob = new Blob([bytes as BlobPart], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
        clearPrepared();
        const url = URL.createObjectURL(blob);
        const stamp = new Date();
        const filename = `青柠集-数据汇总-${stamp.getFullYear()}${String(stamp.getMonth() + 1).padStart(2, '0')}${String(stamp.getDate()).padStart(2, '0')}-${String(stamp.getHours()).padStart(2, '0')}${String(stamp.getMinutes()).padStart(2, '0')}.xlsx`;
        preparedUrl = url; preparedFilename = filename;
        const link = document.createElement('a'); link.href = url; link.download = filename; document.body.append(link); link.click(); link.remove();
        notice = `已生成 ${sheets[0].rows.length - 1} 行逐人汇总、${sheets[1].rows.length - 1} 行任务明细和 ${sheets[2].rows.length - 1} 行签到明细。`;
        error = '';
      } catch (cause) { error = `导出失败：${errorText(cause)}`; notice = ''; }
      finally { exporting = false; finish(); render(); }
    });
  }
  render();
  void Promise.allSettled([membersGateway.load(scope), membersGateway.listArchivedMembers(scope), tasksGateway.list(), apiCommand('checkin.sessions', scope)]).then((results) => {
    const labels = ['人员名册', '已归档人员', '文档任务', '签到任务'];
    const failed = results.findIndex((result) => result.status === 'rejected');
    if (failed >= 0) error = `${labels[failed]}读取失败：${errorText((results[failed] as PromiseRejectedResult).reason)}`;
    else {
      const [active, archived, listedTasks, listedSessions] = results.map((result) => (result as PromiseFulfilledResult<unknown>).value);
      members = [...(active as { members: ManagedMember[] }).members, ...(archived as ManagedMember[])];
      tasks = listedTasks as ExportTask[]; sessions = listedSessions as ExportSession[];
    }
    loading = false; render();
  });
}
