import { accountPanel, bindAccountPanel } from './account-panel.js';
import { feedbackHtml } from './feedback.js';
import { newestFirst } from './recent-order.js';
import { applyButtonHints } from './button-hints.js';
import { beginOperation } from './operation-feedback.js';
import { createMemberWorkspaceGateway, type ManagedMember, type RosterImportRow } from './services/member-workspace.js';
import { apiCommand } from './services/api.js';
import { readXlsxRows } from './services/roster-xlsx.js';
import { readExcelHtmlRoster } from './services/roster-html.js';
import { rosterRows } from './services/roster-rows.js';
import type { WebSession } from './services/auth.js';

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
const personTypeLabel = (value: ManagedMember['personType']) => value === 'student' ? '学生' : value === 'employee' ? '员工' : '未分类';

function readSession(): WebSession {
  const value = JSON.parse(sessionStorage.getItem('qingning-web-session') || 'null') as WebSession | null;
  if (!value?.hasWebAccess || !value.organizationId || !value.managerId) throw new Error('Web login is required.');
  return value;
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];
    if (char === '"' && quoted && text[i + 1] === '"') { cell += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { row.push(cell); cell = ''; }
    else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && text[i + 1] === '\n') i += 1;
      row.push(cell); if (row.some((part) => part.trim())) rows.push(row); row = []; cell = '';
    } else cell += char;
  }
  row.push(cell); if (row.some((part) => part.trim())) rows.push(row);
  return rows;
}

export function renderMemberApp(root: HTMLDivElement) {
  const session = readSession();
  const gateway = createMemberWorkspaceGateway();
  const scope = { organizationId: session.organizationId, managerId: session.managerId };
  let members: ManagedMember[] = [];
  let archivedMembers: ManagedMember[] = [];
  let archiveView = false;
  let query = '';
  let typeFilter = 'all';
  let groupFilter = '';
  let error = '';
  let notice = '';
  let loading = true;
  let importing = false;
  let editing: ManagedMember | undefined;
  let confirmingArchive: ManagedMember | undefined;
  let confirmingRestore: ManagedMember | undefined;
  let confirmingUnbind: ManagedMember | undefined;
  let confirmingGroupDeletion: { name: string; count: number } | undefined;
  let assigningUngrouped = false;
  let assigningGroup = false;
  const selectedMemberIds = new Set<string>();
  let pendingImport: { fileName: string; rows: RosterImportRow[] } | undefined;
  const buttonHints = {
    '#person-logout': '退出当前管理账号并返回扫码登录页',
    '#add-person': '手动新增学生或员工，保存后写入真实名册',
    '#archive-view-toggle': '切换在册人员与已归档人员名单',
    '[data-restore]': '将已归档人员恢复到在册名册及原群组',
    '#cancel-restore': '返回已归档人员名单',
    '#confirm-restore': '核对编号后恢复这名人员',
    '#delete-group': '删除当前群组关联，群组内人员记录会保留',
    '#assign-group': '勾选未分组人员后，输入自定义群组名称进行分配',
    '#person-template': '下载可填写的空白人员导入模板',
    '#cancel-import': '取消本次名册导入，不写入人员数据',
    '#confirm-import': '将确认的名册写入当前组织',
    '#cancel-archive': '返回人员列表，不归档该人员',
    '#confirm-archive': '归档该人员，使其不再显示在当前名册中',
    '#cancel-delete-group': '保留当前群组及人员关联',
    '#confirm-delete-group': '移除当前群组名称，保留人员记录',
    '#cancel-assign-group': '取消分配，保留已勾选人员',
    '#assign-group-form button[type="submit"]': '将已勾选人员加入输入的群组',
    '#close-person': '关闭人员编辑窗口，不保存改动',
    '#cancel-person': '取消人员编辑，不保存改动',
    '#person-form button[type="submit"]': '保存人员资料到真实名册',
    '[data-edit]': '编辑这名人员的身份、编号和群组',
    '[data-archive]': '归档这名人员，操作前会再次确认',
    '[data-unbind]': '仅解除此管理员名册中的微信绑定，不影响其他管理员名册',
    '#cancel-unbind': '保留当前微信绑定',
    '#confirm-unbind': '仅解除当前名册记录的微信绑定',
  };

  const visibleMembers = () => archiveView ? archivedMembers : members;
  const groups = () => {
    const source = visibleMembers();
    const names = [...new Set(source.flatMap((member) => member.groups))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
    const options = names.map((name) => ({ key: `group:${name}`, label: name, count: source.filter((member) => member.groups.includes(name)).length }));
    const ungrouped = source.filter((member) => member.groups.length === 0).length;
    if (ungrouped) options.push({ key: 'ungrouped', label: '未分组', count: ungrouped });
    return options;
  };
  const filtered = () => newestFirst(visibleMembers().filter((member) =>
    (groupFilter === 'ungrouped' ? member.groups.length === 0 : member.groups.includes(groupFilter.slice('group:'.length))) &&
    (typeFilter === 'all' || (member.personType ?? 'unspecified') === typeFilter) &&
    (!query || `${member.name} ${member.memberNo} ${member.groups.join(' ')}`.toLocaleLowerCase().includes(query.toLocaleLowerCase())),
  ), (member) => member.createdAt);

  const listHtml = () => {
    if (loading) return feedbackHtml('正在读取人员名册…');
    const rows = filtered();
    if (!rows.length) return feedbackHtml(archiveView ? '没有符合条件的已归档人员。' : '没有符合条件的人员。可以添加人员或导入名册。');
    const selectable = !archiveView && groupFilter === 'ungrouped';
    return `<div class="person-table member-roster-table"><div class="person-row person-table-head ${selectable ? 'person-selectable-row' : ''}">${selectable ? `<span><input id="select-visible-members" type="checkbox" aria-label="勾选当前列表所有人员" ${rows.every((member) => selectedMemberIds.has(member.id)) ? 'checked' : ''}/></span>` : ''}<span>姓名</span><span>身份</span><span>学号 / 工号</span><span>群组</span><span>状态</span><span>操作</span></div>${rows.map((member) => `<div class="person-row ${selectable ? 'person-selectable-row' : ''}">${selectable ? `<span><input type="checkbox" data-select-member="${esc(member.id)}" aria-label="勾选${esc(member.name)}" ${selectedMemberIds.has(member.id) ? 'checked' : ''}/></span>` : ''}<strong>${esc(member.name)}</strong><span>${personTypeLabel(member.personType)}</span><span>${esc(member.memberNo)}</span><span>${esc(member.groups.join('、') || '未分组')}</span><span>${archiveView ? '已归档' : member.userId ? '已绑定微信' : '待认领'}</span><span class="person-actions">${archiveView ? `<button type="button" data-restore="${esc(member.id)}">恢复</button>` : `<button type="button" data-edit="${esc(member.id)}">编辑</button>${member.userId ? `<button type="button" data-unbind="${esc(member.id)}">解除微信绑定</button>` : ""}<button type="button" data-archive="${esc(member.id)}">归档</button>`}</span></div>`).join('')}</div>`;
  };

  function render() {
    const groupOptions = groups();
    if (!groupOptions.some((group) => group.key === groupFilter)) groupFilter = groupOptions[0]?.key ?? '';
    const currentGroup = groupOptions.find((group) => group.key === groupFilter);
    const groupsToImport = [...new Set(pendingImport?.rows.flatMap((person) => person.groups ?? []) ?? [])];
    const importModal = pendingImport ? `<div class="modal-backdrop"><section class="modal-card person-confirm" role="dialog" aria-modal="true" aria-labelledby="import-title"><h2 id="import-title">确认导入真实名册</h2><p>文件：${esc(pendingImport.fileName)}</p><p>目标组织：${esc(session.organizationName)} · ${pendingImport.rows.length} 名人员${groupsToImport.length === 1 ? ` · 群组“${esc(groupsToImport[0])}”` : ''}</p><div class="modal-actions"><button type="button" class="secondary" id="cancel-import">取消</button><button type="button" class="primary" id="confirm-import">确认导入</button></div></section></div>` : '';
    const archiveModal = confirmingArchive ? `<div class="modal-backdrop"><section class="modal-card person-confirm" role="dialog" aria-modal="true" aria-labelledby="archive-title"><h2 id="archive-title">归档人员</h2><p>归档后，${esc(confirmingArchive.name)} 将不再显示在当前名册中。</p><div class="modal-actions"><button type="button" class="secondary" id="cancel-archive">取消</button><button type="button" class="primary" id="confirm-archive">确认归档</button></div></section></div>` : '';
    const restoreModal = confirmingRestore ? `<div class="modal-backdrop"><section class="modal-card person-confirm" role="dialog" aria-modal="true" aria-labelledby="restore-title"><h2 id="restore-title">恢复人员</h2><p>将 ${esc(confirmingRestore.name)} 恢复到在册人员及原群组。恢复前会核对学号或工号。</p><div class="modal-actions"><button type="button" class="secondary" id="cancel-restore">取消</button><button type="button" class="primary" id="confirm-restore">确认恢复</button></div></section></div>` : '';
    const unbindModal = confirmingUnbind ? `<div class="modal-backdrop"><section class="modal-card person-confirm" role="dialog" aria-modal="true" aria-labelledby="unbind-title"><h2 id="unbind-title">解除本名册微信绑定</h2><p>将 ${esc(confirmingUnbind.name)}（${esc(confirmingUnbind.memberNo)}）在当前管理员名册中的微信绑定解除。人员、群组和已有记录会保留；其他管理员的名册及微信账号不受影响。</p><p>若同一编号仍绑定在其他管理员名册，新微信账号无法认领该编号，需分别核对后处理。</p><div class="modal-actions"><button type="button" class="secondary" id="cancel-unbind">取消</button><button type="button" class="primary" id="confirm-unbind">确认解除</button></div></section></div>` : '';
    const deleteGroupModal = confirmingGroupDeletion ? `<div class="modal-backdrop"><section class="modal-card person-confirm" role="dialog" aria-modal="true" aria-labelledby="delete-group-title"><h2 id="delete-group-title">删除群组</h2><p>将从 ${confirmingGroupDeletion.count} 名人员的记录中移除“${esc(confirmingGroupDeletion.name)}”。人员记录会保留。</p><div class="modal-actions"><button type="button" class="secondary" id="cancel-delete-group">取消</button><button type="button" class="primary" id="confirm-delete-group">确认删除群组</button></div></section></div>` : '';
    const assignGroupModal = assigningUngrouped ? `<div class="modal-backdrop"><form class="modal-card person-confirm" id="assign-group-form" role="dialog" aria-modal="true" aria-labelledby="assign-group-title"><h2 id="assign-group-title">为所选人员建立群组</h2><p>将勾选的 ${selectedMemberIds.size} 名人员加入自定义群组，人员记录会保留。</p><label class="field"><span>群组名称</span><input name="groupName" required maxlength="80" autocomplete="off" placeholder="输入群组名称"/></label><div class="modal-actions"><button type="button" class="secondary" id="cancel-assign-group">取消</button><button type="submit" class="primary">确认分配</button></div></form></div>` : '';
    root.innerHTML = `<main class="person-shell"><aside class="person-side"><a class="brand brand-link" href="#/members" data-brand-logout title="退出登录并返回扫码登录页"><img src="./assets/logo-qingningji-v1.png" alt=""/><strong>青柠集</strong></a><p class="product">任务与考勤管理</p><nav><a class="active" href="#/members">人员管理</a><a href="#/tasks">任务管理</a><a href="#/checkin">签到</a><a href="#/export">数据导出</a>${session.role === "super_admin" ? `<a href="#/applications">管理员申请</a>` : ""}<a href="#/my">我的任务</a></nav>${accountPanel(session)}</aside><section class="person-main"><header class="person-head"><div><p>人员管理</p><h1>${archiveView ? '已归档人员' : '在册人员'}</h1><span>${archiveView ? '查看并恢复已归档的人员。' : '查看和维护当前组织的人员名册。'}</span></div><div class="person-head-actions"><button class="secondary" id="archive-view-toggle" type="button">${archiveView ? '返回在册人员' : '已归档人员'}</button>${archiveView ? '' : '<button class="primary" id="add-person" type="button">添加人员</button>'}</div></header><div class="person-tools"><div class="person-group-control"><label class="person-group-filter">群组<select id="person-group-filter" aria-label="按群组查看人员" ${groupOptions.length ? '' : 'disabled'}>${groupOptions.map((group) => `<option value="${esc(group.key)}" ${group.key === groupFilter ? 'selected' : ''}>${esc(group.label)}（${group.count} 人）</option>`).join('')}</select></label>${!archiveView && currentGroup && currentGroup.key !== 'ungrouped' ? `<button type="button" class="person-delete-group" id="delete-group" aria-label="删除当前群组：${esc(currentGroup.label)}">删除群组</button>` : !archiveView && currentGroup?.key === 'ungrouped' ? `<button type="button" class="person-assign-group" id="assign-group" ${selectedMemberIds.size ? '' : 'disabled'}>建立群组（已选 ${selectedMemberIds.size} 人）</button>` : ''}</div><input id="person-search" aria-label="搜索人员" placeholder="搜索姓名、编号或群组" value="${esc(query)}"/><select id="person-type-filter" aria-label="筛选人员类型"><option value="all" ${typeFilter === 'all' ? 'selected' : ''}>全部人员</option><option value="student" ${typeFilter === 'student' ? 'selected' : ''}>学生</option><option value="employee" ${typeFilter === 'employee' ? 'selected' : ''}>员工</option><option value="unspecified" ${typeFilter === 'unspecified' ? 'selected' : ''}>未分类</option></select>${archiveView ? '' : `<label class="secondary person-upload ${importing ? 'is-busy' : ''}" title="选择名册文件，预览确认后写入真实人员数据；支持 CSV、XLSX 和 XLS" aria-disabled="${importing}">导入名册<input id="person-file" type="file" accept=".csv,.xlsx,.xls" ${importing ? 'disabled' : ''} hidden/></label><button class="secondary" id="person-template" type="button">下载空白模板</button>`}</div>${error ? feedbackHtml(error, 'error') : ''}${notice ? feedbackHtml(notice, 'success') : ''}<p class="person-group-summary">${currentGroup ? `当前群组：${esc(currentGroup.label)} · ${filtered().length} 人` : ''}</p><section class="person-list">${listHtml()}</section></section>${importModal}${archiveModal}${deleteGroupModal}${assignGroupModal}${editing ? `<div class="modal-backdrop"><form class="modal-card" id="person-form"><div class="modal-head"><h2>${editing.id ? '编辑人员' : '添加人员'}</h2><button type="button" class="icon-button" id="close-person">×</button></div><label class="field"><span>姓名</span><input name="name" required value="${esc(editing.name)}"/></label><label class="field"><span>人员身份</span><select name="personType" required><option value="">请选择</option><option value="student" ${editing.personType === 'student' ? 'selected' : ''}>学生</option><option value="employee" ${editing.personType === 'employee' ? 'selected' : ''}>员工</option></select></label><label class="field"><span>学号或工号</span><input name="memberNo" required value="${esc(editing.memberNo)}"/></label><label class="field"><span>群组</span><input name="groups" value="${esc(editing.groups.join('；'))}" placeholder="多个群组用分号分隔"/></label><div class="modal-actions"><button type="button" class="secondary" id="cancel-person">取消</button><button type="submit" class="primary">保存人员</button></div></form></div>` : ''}</main>`;
    if (confirmingRestore) root.insertAdjacentHTML('beforeend', restoreModal);
    if (confirmingUnbind) root.insertAdjacentHTML('beforeend', unbindModal);
    applyButtonHints(root, buttonHints);
    bindAccountPanel(root, session);

    function bindMemberRows() {
      root.querySelectorAll<HTMLInputElement>('[data-select-member]').forEach((checkbox) => checkbox.addEventListener('change', () => {
        const id = checkbox.dataset.selectMember;
        if (!id) return;
        if (checkbox.checked) selectedMemberIds.add(id); else selectedMemberIds.delete(id);
        updateSelectionControls();
      }));
      root.querySelector<HTMLInputElement>('#select-visible-members')?.addEventListener('change', (event) => {
        const checked = (event.currentTarget as HTMLInputElement).checked;
        filtered().forEach((member) => { if (checked) selectedMemberIds.add(member.id); else selectedMemberIds.delete(member.id); });
        root.querySelectorAll<HTMLInputElement>('[data-select-member]').forEach((checkbox) => { checkbox.checked = checked; });
        updateSelectionControls();
      });
      root.querySelectorAll<HTMLButtonElement>('[data-edit]').forEach((button) => button.addEventListener('click', () => { editing = members.find((member) => member.id === button.dataset.edit); render(); }));
      root.querySelectorAll<HTMLButtonElement>('[data-unbind]').forEach((button) => button.addEventListener('click', () => { confirmingUnbind = members.find((member) => member.id === button.dataset.unbind && Boolean(member.userId)); render(); }));
      root.querySelectorAll<HTMLButtonElement>('[data-archive]').forEach((button) => button.addEventListener('click', () => {
        confirmingArchive = members.find((item) => item.id === button.dataset.archive);
        render();
      }));
      root.querySelectorAll<HTMLButtonElement>('[data-restore]').forEach((button) => button.addEventListener('click', () => {
        confirmingRestore = archivedMembers.find((item) => item.id === button.dataset.restore);
        render();
      }));
    }
    function updateSelectionControls() {
      const button = root.querySelector<HTMLButtonElement>('#assign-group');
      if (button) { button.disabled = selectedMemberIds.size === 0; button.textContent = `建立群组（已选 ${selectedMemberIds.size} 人）`; }
      const selectVisible = root.querySelector<HTMLInputElement>('#select-visible-members');
      if (selectVisible) {
        const selectedVisible = filtered().filter((member) => selectedMemberIds.has(member.id)).length;
        selectVisible.checked = selectedVisible > 0 && selectedVisible === filtered().length;
        selectVisible.indeterminate = selectedVisible > 0 && selectedVisible < filtered().length;
      }
    }
    function updateSearchResults() {
      const summary = root.querySelector<HTMLElement>('.person-group-summary');
      if (summary && currentGroup) summary.textContent = `当前群组：${currentGroup.label} · ${filtered().length} 人`;
      const list = root.querySelector<HTMLElement>('.person-list');
      if (list) list.innerHTML = listHtml();
      applyButtonHints(root, buttonHints);
      bindMemberRows();
      updateSelectionControls();
    }
    bindMemberRows();
    updateSelectionControls();
    const searchInput = root.querySelector<HTMLInputElement>('#person-search');
    if (searchInput) {
      let composing = false;
      searchInput.addEventListener('compositionstart', () => { composing = true; });
      searchInput.addEventListener('compositionend', () => {
        composing = false;
        query = searchInput.value.trim();
        updateSearchResults();
      });
      searchInput.addEventListener('input', (event) => {
        if (composing || (event as InputEvent).isComposing) return;
        query = searchInput.value.trim();
        updateSearchResults();
      });
    }
    root.querySelector<HTMLSelectElement>('#person-group-filter')?.addEventListener('change', (event) => { groupFilter = (event.currentTarget as HTMLSelectElement).value; selectedMemberIds.clear(); query = ''; typeFilter = 'all'; render(); });
    root.querySelector<HTMLSelectElement>('#person-type-filter')?.addEventListener('change', (event) => { typeFilter = (event.currentTarget as HTMLSelectElement).value; render(); });
    root.querySelector<HTMLButtonElement>('#add-person')?.addEventListener('click', () => { editing = { id: '', name: '', memberNo: '', personType: 'student', groups: currentGroup && currentGroup.key !== 'ungrouped' ? [currentGroup.label] : [] }; render(); });
    root.querySelector<HTMLButtonElement>('#archive-view-toggle')?.addEventListener('click', async (event) => {
      if (archiveView) { archiveView = false; groupFilter = ''; query = ''; typeFilter = 'all'; render(); return; }
      const finish = beginOperation('正在读取已归档人员…', event.currentTarget as HTMLButtonElement);
      try {
        archivedMembers = await gateway.listArchivedMembers(scope);
        archiveView = true; groupFilter = ''; query = ''; typeFilter = 'all'; selectedMemberIds.clear(); error = ''; notice = '';
      } catch (cause) { error = cause instanceof Error ? cause.message : '已归档人员读取失败，请重试。'; }
      finally { finish(); render(); }
    });
    root.querySelector<HTMLButtonElement>('#cancel-archive')?.addEventListener('click', () => { confirmingArchive = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#cancel-unbind')?.addEventListener('click', () => { confirmingUnbind = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#confirm-unbind')?.addEventListener('click', async (event) => {
      const member = confirmingUnbind; if (!member) return;
      const finish = beginOperation(`正在解除${member.name}在本名册的微信绑定…`, event.currentTarget as HTMLButtonElement);
      try {
        await gateway.unbindMember(scope, member.id);
        const workspace = await gateway.load(scope);
        members = workspace.members;
        if (members.find((item) => item.id === member.id)?.userId) throw new Error('解绑后名册核对未通过，请刷新后重试。');
        confirmingUnbind = undefined;
        notice = `${member.name} 在本名册的微信绑定已解除，其他管理员名册不受影响。`;
        error = '';
      } catch (cause) { confirmingUnbind = undefined; error = cause instanceof Error ? cause.message : '解除绑定失败，请重试。'; }
      finally { finish(); render(); }
    });
    root.querySelector<HTMLButtonElement>('#cancel-restore')?.addEventListener('click', () => { confirmingRestore = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#confirm-restore')?.addEventListener('click', async (event) => {
      const member = confirmingRestore; if (!member) return;
      const finish = beginOperation(`正在恢复${member.name}并核对名册…`, event.currentTarget as HTMLButtonElement);
      try {
        await gateway.restoreMember(scope, member.id);
        const [workspace, archived] = await Promise.all([gateway.load(scope), gateway.listArchivedMembers(scope)]);
        members = workspace.members; archivedMembers = archived;
        if (!members.some((item) => item.id === member.id) || archivedMembers.some((item) => item.id === member.id)) throw new Error('恢复后名册核对未通过，请刷新后重试。');
        confirmingRestore = undefined; notice = `${member.name} 已恢复到在册人员。`; error = '';
      } catch (cause) { confirmingRestore = undefined; error = cause instanceof Error ? cause.message : '恢复失败，请重试。'; }
      finally { finish(); render(); }
    });
    root.querySelector<HTMLButtonElement>('#delete-group')?.addEventListener('click', () => {
      if (!currentGroup || currentGroup.key === 'ungrouped') return;
      confirmingGroupDeletion = { name: currentGroup.label, count: currentGroup.count };
      render();
    });
    root.querySelector<HTMLButtonElement>('#cancel-delete-group')?.addEventListener('click', () => { confirmingGroupDeletion = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#assign-group')?.addEventListener('click', () => { if (!selectedMemberIds.size) return; assigningUngrouped = true; render(); });
    root.querySelector<HTMLButtonElement>('#cancel-assign-group')?.addEventListener('click', () => { assigningUngrouped = false; render(); });
    root.querySelector<HTMLFormElement>('#assign-group-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (assigningGroup) return;
      const groupName = String(new FormData(event.currentTarget as HTMLFormElement).get('groupName') ?? '').trim();
      if (!groupName || /[；;]/.test(groupName)) { error = '群组名称不能为空，且不能包含分号。'; assigningUngrouped = false; render(); return; }
      const ungrouped = members.filter((member) => member.groups.length === 0 && selectedMemberIds.has(member.id));
      if (!ungrouped.length) { assigningUngrouped = false; render(); return; }
      const finish = beginOperation('正在分配群组并核对人员…', (event.currentTarget as HTMLFormElement).querySelector<HTMLButtonElement>('button[type="submit"]') ?? undefined);
      assigningUngrouped = false;
      assigningGroup = true;
      error = '';
      notice = '';
      render();
      try {
        await gateway.importRoster(scope, ungrouped.map((member) => ({ name: member.name, memberNo: member.memberNo, groups: [groupName] })));
        const workspace = await gateway.load(scope);
        members = workspace.members;
        if (ungrouped.some((member) => !members.find((saved) => saved.id === member.id)?.groups.includes(groupName))) throw new Error('群组分配未全部完成，请刷新名册核对。');
        groupFilter = `group:${groupName}`;
        selectedMemberIds.clear();
        query = '';
        typeFilter = 'all';
        notice = `${ungrouped.length} 名人员已加入群组“${groupName}”。`;
      } catch (cause) { error = cause instanceof Error ? cause.message : '分配群组失败，请重试。'; }
      finally { assigningGroup = false; finish(); render(); }
    });
    root.querySelector<HTMLButtonElement>('#confirm-delete-group')?.addEventListener('click', async (event) => {
      const group = confirmingGroupDeletion;
      if (!group) return;
      const finish = beginOperation(`正在删除群组“${group.name}”并核对结果…`, event.currentTarget as HTMLButtonElement);
      try {
        const result = await gateway.deleteGroup(scope, group.name);
        confirmingGroupDeletion = undefined;
        groupFilter = '';
        notice = `已删除群组“${group.name}”，${result.affectedMembers} 名人员记录已保留。`;
        error = '';
        await load();
      } catch (cause) {
        confirmingGroupDeletion = undefined;
        error = cause instanceof Error ? cause.message : '删除群组失败，请重试。';
        render();
      } finally { finish(); }
    });
    root.querySelector<HTMLButtonElement>('#confirm-archive')?.addEventListener('click', async (event) => {
      const member = confirmingArchive; if (!member) return;
      const finish = beginOperation(`正在归档${member.name}…`, event.currentTarget as HTMLButtonElement);
      try { await gateway.archiveMember(scope, member.id); confirmingArchive = undefined; notice = `${member.name} 已归档。`; error = ''; await load(); }
      catch (cause) { confirmingArchive = undefined; error = cause instanceof Error ? cause.message : '归档失败，请重试。'; render(); }
      finally { finish(); }
    });
    root.querySelector<HTMLButtonElement>('#close-person')?.addEventListener('click', () => { editing = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#cancel-person')?.addEventListener('click', () => { editing = undefined; render(); });
    root.querySelector<HTMLFormElement>('#person-form')?.addEventListener('submit', async (event) => {
      event.preventDefault(); const data = new FormData(event.currentTarget as HTMLFormElement);
      const row: RosterImportRow = { name: String(data.get('name') ?? '').trim(), memberNo: String(data.get('memberNo') ?? '').trim(), personType: String(data.get('personType')) as 'student' | 'employee', groups: String(data.get('groups') ?? '').split(/[；;]/).map((part) => part.trim()).filter(Boolean) };
      const finish = beginOperation('正在保存人员并核对名册…', (event.currentTarget as HTMLFormElement).querySelector<HTMLButtonElement>('button[type="submit"]') ?? undefined);
      try { if (editing?.id) await gateway.updateMember(scope, editing.id, row); else await gateway.importRoster(scope, [row]); editing = undefined; notice = '人员已保存。'; error = ''; await load(); } catch (cause) { error = cause instanceof Error ? cause.message : '保存失败，请重试。'; render(); }
      finally { finish(); }
    });
    root.querySelector<HTMLInputElement>('#person-file')?.addEventListener('change', async (event) => {
      const file = (event.currentTarget as HTMLInputElement).files?.[0]; if (!file || importing) return;
      const finish = beginOperation('正在解析名册文件…');
      try {
        const name = file.name.toLowerCase();
        const rows = name.endsWith('.xlsx') ? await readXlsxRows(file) : name.endsWith('.xls') ? await readExcelHtmlRoster(file) : parseCsv(await file.text());
        pendingImport = { fileName: file.name, rows: rosterRows(rows) };
        error = ''; notice = ''; render();
      } catch (cause) { error = cause instanceof Error ? cause.message : '文件解析失败，请核对格式。'; render(); }
      finally { finish(); }
    });
    root.querySelector<HTMLButtonElement>('#cancel-import')?.addEventListener('click', () => { pendingImport = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#confirm-import')?.addEventListener('click', async (event) => {
      const data = pendingImport?.rows; if (!data || importing) return;
      const finish = beginOperation('正在导入名册并核对入库结果…', event.currentTarget as HTMLButtonElement);
      pendingImport = undefined; importing = true; error = ''; notice = ''; render();
      try {
        const result = await gateway.importRoster(scope, data);
        const workspace = await gateway.load(scope);
        const savedByNumber = new Map(workspace.members.map((member) => [member.memberNo, member]));
        const missing = data.filter((person) => {
          const saved = savedByNumber.get(person.memberNo);
          return !saved || saved.name !== person.name || saved.personType !== person.personType || !(person.groups ?? []).every((group) => saved.groups.includes(group));
        });
        if (missing.length) throw new Error(`名册读回核对未通过：${missing.length} 名人员仍未完整入库。请重试同一文件。`);
        members = workspace.members;
        const groups = [...new Set(data.flatMap((person) => person.groups ?? []))];
        if (groups.length === 1) groupFilter = `group:${groups[0]}`;
        notice = `名册已核对：${data.length} 名人员已入库，本次新增 ${result.createdMembers.length} 名${groups.length === 1 ? `，群组“${groups[0]}”` : ''}。`;
      } catch (cause) {
        error = cause instanceof Error ? cause.message : '导入失败，请核对文件。';
        try { members = (await gateway.load(scope)).members; } catch { /* 保留可见的导入错误 */ }
      } finally { importing = false; finish(); render(); }
    });
    root.querySelector<HTMLButtonElement>('#person-template')?.addEventListener('click', () => {
      const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob(['\uFEFF姓名,成员编号,身份,群组\n'], { type: 'text/csv;charset=utf-8' })); link.download = '青柠集人员导入空白模板.csv'; link.click(); URL.revokeObjectURL(link.href);
    });
  }

  async function load() {
    loading = true; render();
    try { const workspace = await gateway.load(scope); members = workspace.members; error = ''; }
    catch (cause) { members = []; error = cause instanceof Error ? cause.message : '人员名册读取失败，请刷新重试。'; }
    finally { loading = false; render(); }
  }
  void load();
}
