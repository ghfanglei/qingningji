import { getNavigation, resolveRoute, type WebContext } from './routes.js';

type WebSession = WebContext & { displayName: string; organizationName: string };
type Activity = { id: string; name: string; location: string; group: string; startAt: string; endAt: string; status: string };
type Task = { id: string; name: string; content: string; target: string; dueAt: string; fileTypes: string; maxFileSizeMb: number; status: string; submissions: number };
type Member = { id: string; name: string; memberNo: string; group: string };
type Device = { id: string; name: string; serial: string; administrator: string };
type DemoState = { activities: Activity[]; tasks: Task[]; members: Member[]; devices: Device[] };

const previewSession: WebSession = { hasWebAccess: true, role: 'super_admin', permissions: [], displayName: '方磊', organizationName: '青柠集' };
const initialState: DemoState = {
  activities: [{ id: 'activity-1', name: '每周主题活动', location: '教学楼 A201', group: '2026 秋季成员', startAt: '2026-09-01 08:00', endAt: '2026-12-25 17:00', status: '进行中' }],
  tasks: [{ id: 'task-1', name: '本周阅读反馈', content: '提交一份本周阅读摘要。', target: '每周主题活动', dueAt: '随活动结束', fileTypes: 'PDF、Word', maxFileSizeMb: 20, status: '已发布', submissions: 1 }],
  members: [{ id: 'm-1', name: '林青', memberNo: '20260001', group: '2026 秋季成员' }, { id: 'm-2', name: '周柯', memberNo: '20260003', group: '2026 秋季成员' }],
  devices: [{ id: 'd-1', name: '青柠信标 01', serial: 'QN-IB-2026-001', administrator: '方磊' }],
};

function sessionFromStorage(): WebSession {
  try {
    const value = JSON.parse(sessionStorage.getItem('qingning-web-session') || 'null') as Partial<WebSession> | null;
    if (value?.hasWebAccess && (value.role === 'super_admin' || value.role === 'admin' || value.role === 'member')) return { ...previewSession, ...value, permissions: Array.isArray(value.permissions) ? value.permissions.filter((item): item is string => typeof item === 'string') : [] };
  } catch { /* 使用本地预览身份 */ }
  return previewSession;
}

function readState(): DemoState {
  try { const value = JSON.parse(localStorage.getItem('qingning-web-demo') || 'null') as DemoState | null; if (value?.activities && value.tasks && value.members && value.devices) return value; } catch { /* 使用默认演示数据 */ }
  return structuredClone(initialState);
}
function saveState(state: DemoState) { localStorage.setItem('qingning-web-demo', JSON.stringify(state)); }
function esc(value: unknown) { return String(value ?? '').replace(/[&<>'"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', "'": '&#39;', '"': '&quot;' }[char] || char)); }
function currentPath() { const path = location.hash.replace(/^#/, ''); return path.startsWith('/') ? path : '/today'; }
function formatDate(value: string) { return value ? value.replace('T', ' ') : '—'; }

const copy: Record<string, { eyebrow: string; title: string; description: string; action?: string }> = {
  today: { eyebrow: '统一管理中心', title: '把现场的事，办得清楚一点。', description: '活动、任务和待处理事项会集中显示在这里。' },
  activities: { eyebrow: '活动管理', title: '活动管理', description: '创建活动、设置参与范围，并查看每次活动的签到名单。', action: '新建活动' },
  tasks: { eyebrow: '任务管理', title: '任务管理', description: '发布活动任务或独立任务，查看提交并记录评分。', action: '新建任务' },
  members: { eyebrow: '成员名册', title: '成员名册', description: '通过 Excel 导入成员和群组，并处理资料修改申请。', action: '导入名册' },
  data: { eyebrow: '数据导出', title: '数据导出', description: '按当前管理员范围下载成员、签到、任务和评分。' },
  venues: { eyebrow: '设备', title: '设备', description: '查看授权的 iBeacon；超级管理员可以录入和绑定设备。', action: '录入设备' },
  extensions: { eyebrow: '功能中心', title: '功能中心', description: '后续功能保持独立扩展，不影响当前数据。' },
  settings: { eyebrow: '权限与设置', title: '权限与设置', description: '审核普通管理员申请，并查看授权范围。' },
};

function table(headers: string[], rows: string[]) { return `<div class="data-table"><div class="data-row data-head">${headers.map((header) => `<span>${header}</span>`).join('')}</div>${rows.join('')}</div>`; }
function modal(title: string, body: string, submit = '保存') { return `<div class="modal-backdrop show" id="modal"><form class="modal-card" id="modal-form"><div class="modal-head"><h2>${title}</h2><button type="button" class="icon-button" data-close-modal aria-label="关闭">×</button></div>${body}<div class="modal-actions"><button type="button" class="secondary" data-close-modal>取消</button><button class="primary" type="submit">${submit}</button></div></form></div>`; }
function field(label: string, name: string, value = '', type = 'text', hint = '') { return `<label class="field"><span>${label}</span><input name="${name}" type="${type}" value="${esc(value)}" required />${hint ? `<small>${hint}</small>` : ''}</label>`; }

export function renderApp(root: HTMLDivElement) {
  const session = sessionFromStorage();
  const state = readState();
  let sideOpen = false;
  let modalHtml = '';
  const navigate = (path: string) => { location.hash = path; };

  const dashboard = () => `<div class="summary-grid"><article class="summary-card"><small>进行中的活动</small><strong>${state.activities.filter((item) => item.status === '进行中').length}</strong><p>自动签到按活动计划运行。</p></article><article class="summary-card"><small>待处理任务</small><strong>${state.tasks.length}</strong><p>成员提交后可在任务管理中评分。</p></article><article class="summary-card"><small>成员总数</small><strong>${state.members.length}</strong><p>来自当前管理员的名册。</p></article><article class="summary-card"><small>已授权设备</small><strong>${state.devices.length}</strong><p>iBeacon 为首选签到方式。</p></article></div><div class="quick-links"><button class="primary" data-nav="/activities">管理活动</button><button class="secondary" data-nav="/tasks">查看任务</button><button class="secondary" data-nav="/data">导出数据</button></div>`;
  const activities = () => table(['活动', '地点 / 时间', '状态', '操作'], state.activities.map((item) => `<div class="data-row"><span><b>${esc(item.name)}</b><small>${esc(item.group)}</small></span><span>${esc(item.location)}<small>${formatDate(item.startAt)} 至 ${formatDate(item.endAt)}</small></span><span><i class="tag">${esc(item.status)}</i></span><span class="row-actions"><button data-edit-activity="${item.id}" title="编辑活动设置">编辑</button><button data-delete-activity="${item.id}" title="删除活动">删除</button><a href="./attendance-board-preview.html?activity=${encodeURIComponent(item.id)}" target="_blank" title="打开签到投影页">签到页</a></span></div>`));
  const tasks = () => table(['任务', '目标 / 截止', '提交', '操作'], state.tasks.map((item) => `<div class="data-row"><span><b>${esc(item.name)}</b><small>${esc(item.content)}</small></span><span>${esc(item.target)}<small>${esc(item.dueAt)}</small></span><span>${item.submissions} 份<small>${esc(item.fileTypes)} · ≤ ${item.maxFileSizeMb} MB</small></span><span class="row-actions"><button data-edit-task="${item.id}" title="编辑任务规则">编辑</button><button data-delete-task="${item.id}" title="删除任务">删除</button></span></div>`));
  const members = () => `<div class="toolbar"><label class="search"><span>⌕</span><input id="member-search" placeholder="搜索姓名或成员编号" /></label><label class="file-upload" title="选择 Excel 名册文件">选择 Excel 文件<input id="member-file" type="file" accept=".xlsx,.xls,.csv" hidden /></label></div>${table(['成员', '成员编号', '所属群组'], state.members.map((item) => `<div class="data-row member-row"><span><b>${esc(item.name)}</b></span><span>${esc(item.memberNo)}</span><span><i class="chip">${esc(item.group)}</i></span></div>`))}<p class="helper" id="member-import-status">Excel 导入后会先预检，确认后写入当前管理员名册。</p>`;
  const data = () => `<div class="export-list">${[['members', '成员名册', '姓名、成员编号和所属群组'], ['attendance', '签到明细', '按活动导出每名成员的签到状态和核验方式'], ['tasks', '任务列表', '任务目标、截止时间和提交规则'], ['submissions', '任务提交与评分', '提交状态、评分、评语和附件名称']].map(([kind, title, desc]) => `<div class="export-item"><div><b>${title}</b><small>${desc}</small></div><button class="secondary" data-export="${kind}" title="下载 ${title} CSV">导出 CSV</button></div>`).join('')}</div>`;
  const devices = () => table(['设备', '序列号', '绑定管理员'], state.devices.map((item) => `<div class="data-row"><span><b>${esc(item.name)}</b></span><span>${esc(item.serial)}</span><span>${esc(item.administrator)}<button class="text-button" data-bind-device="${item.id}" title="调整设备绑定">调整绑定</button></span></div>`));
  const settings = () => `<div class="settings-card"><h3>管理员申请</h3><p>超级管理员审核普通管理员的使用权限，授权范围只影响自己的工作空间。</p><div class="empty-inline">暂无待审核申请</div></div><div class="settings-card"><h3>权限原则</h3><p>成员只能查看自己的任务与签到；管理员只能管理自己创建或被授权的活动、任务、成员和设备。</p></div>`;
  const extensions = () => `<div class="extension-grid"><article><b>签到与互动</b><p>已支持 iBeacon 主签到、二维码辅助和互动点名。</p><i class="tag">已启用</i></article><article><b>毕设脚手架</b><p>后续可作为独立资源模块接入。</p><i class="tag muted">规划中</i></article><article><b>心理减压与面积迷宫</b><p>独立功能，不占用当前管理流程。</p><i class="tag muted">规划中</i></article></div>`;
  const renderContent = (id: string) => ({ today: dashboard, activities, tasks, members, data, venues: devices, settings, extensions }[id as keyof typeof copy] || (() => '<div class="empty-state"><i>🍋</i><strong>当前账号没有此功能权限</strong></div>'))();

  const showActivityModal = (existing?: Activity) => { modalHtml = modal(existing ? '编辑活动' : '新建活动', `${field('活动名称', 'name', existing?.name || '')}${field('活动地点', 'location', existing?.location || '', 'text', '场地只在活动中填写，不与设备绑定')}${field('参与群组', 'group', existing?.group || '2026 秋季成员')}${field('开始时间', 'startAt', existing?.startAt || '', 'datetime-local')}${field('结束时间', 'endAt', existing?.endAt || '', 'datetime-local')}<input type="hidden" name="kind" value="activity"/><input type="hidden" name="id" value="${existing?.id || ''}"/>`); render(); };
  const showTaskModal = (existing?: Task) => { const activityOptions = state.activities.map((item) => `<option ${existing?.target === item.name ? 'selected' : ''}>${esc(item.name)}</option>`).join(''); modalHtml = modal(existing ? '编辑任务' : '新建任务', `${field('任务名称', 'name', existing?.name || '')}${field('任务内容', 'content', existing?.content || '')}<label class="field"><span>关联范围</span><select name="target"><option>独立任务 · 选择群组</option>${activityOptions}</select></label>${field('截止时间', 'dueAt', existing?.dueAt || '随活动结束')}${field('允许格式', 'fileTypes', existing?.fileTypes || 'PDF、Word', 'text', '多个格式用顿号分隔')}${field('单文件大小上限（MB）', 'maxFileSizeMb', String(existing?.maxFileSizeMb || 20), 'number', '建议 1–100 MB')}<input type="hidden" name="kind" value="task"/><input type="hidden" name="id" value="${existing?.id || ''}"/>`); render(); };
  const showDeviceModal = () => { modalHtml = modal('录入设备', `${field('设备名称', 'name', '')}${field('设备序列号', 'serial', '')}<input type="hidden" name="kind" value="device"/>`); render(); };

  const render = () => {
    const navigation = getNavigation(session); const activeId = resolveRoute(session, currentPath()); const active = copy[activeId] || { eyebrow: '青柠集', title: '无权限页面', description: '当前账号没有此功能的使用权限。' };
    root.innerHTML = `<main class="shell ${sideOpen ? 'side-open' : ''}"><aside class="side"><div class="brand"><img src="./assets/logo-qingningji-v1.png" alt="青柠集"/><strong>青柠集</strong></div><p class="product">统一管理中心</p><nav aria-label="主要功能">${navigation.map((item) => `<a href="#${item.path}" class="${item.id === activeId ? 'active' : ''}">${item.label}</a>`).join('')}</nav><section class="account"><span class="avatar">${esc(session.displayName.slice(0, 1))}</span><span><b>${esc(session.displayName)}</b><small>${session.role === 'super_admin' ? '超级管理员' : session.role === 'admin' ? '管理员' : '成员'}</small></span><button type="button" id="logout" title="退出当前账号并返回登录页">退出登录</button></section><p class="legal">© 2026 青柠集</p></aside><section class="workspace"><header class="mobile-bar"><button type="button" id="menu">菜单</button><span>${esc(session.organizationName)}</span></header><header class="page-head"><div><span class="eyebrow">${active.eyebrow}</span><h1>${active.title}</h1><p>${active.description}</p></div>${active.action ? `<button type="button" class="primary" id="primary-action" title="${active.action}">${active.action}</button>` : ''}</header><section class="module-stage" id="module-stage">${renderContent(activeId)}</section></section><button type="button" class="scrim" id="scrim" aria-label="关闭功能菜单"></button>${modalHtml}</main>`;
    modalHtml = '';
    root.querySelector<HTMLButtonElement>('#menu')?.addEventListener('click', () => { sideOpen = true; render(); }); root.querySelector<HTMLButtonElement>('#scrim')?.addEventListener('click', () => { sideOpen = false; render(); }); root.querySelector<HTMLButtonElement>('#logout')?.addEventListener('click', () => { sessionStorage.removeItem('qingning-web-session'); location.href = './login-preview.html'; });
    root.querySelector<HTMLButtonElement>('#primary-action')?.addEventListener('click', () => activeId === 'activities' ? showActivityModal() : activeId === 'tasks' ? showTaskModal() : activeId === 'venues' ? showDeviceModal() : activeId === 'members' ? root.querySelector<HTMLInputElement>('#member-file')?.click() : undefined);
    root.querySelectorAll<HTMLElement>('[data-nav]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.nav || '/today'))); root.querySelectorAll<HTMLElement>('[data-close-modal]').forEach((button) => button.addEventListener('click', () => render()));
    root.querySelectorAll<HTMLElement>('[data-edit-activity]').forEach((button) => button.addEventListener('click', () => showActivityModal(state.activities.find((item) => item.id === button.dataset.editActivity)))); root.querySelectorAll<HTMLElement>('[data-delete-activity]').forEach((button) => button.addEventListener('click', () => { state.activities = state.activities.filter((item) => item.id !== button.dataset.deleteActivity); saveState(state); render(); }));
    root.querySelectorAll<HTMLElement>('[data-edit-task]').forEach((button) => button.addEventListener('click', () => showTaskModal(state.tasks.find((item) => item.id === button.dataset.editTask)))); root.querySelectorAll<HTMLElement>('[data-delete-task]').forEach((button) => button.addEventListener('click', () => { state.tasks = state.tasks.filter((item) => item.id !== button.dataset.deleteTask); saveState(state); render(); }));
    root.querySelector<HTMLFormElement>('#modal-form')?.addEventListener('submit', (event) => { event.preventDefault(); const data = new FormData(event.currentTarget as HTMLFormElement); const kind = String(data.get('kind')); const id = String(data.get('id')); if (kind === 'activity') { const value: Activity = { id: id || `activity-${Date.now()}`, name: String(data.get('name')), location: String(data.get('location')), group: String(data.get('group')), startAt: String(data.get('startAt')), endAt: String(data.get('endAt')), status: '草稿' }; const index = state.activities.findIndex((item) => item.id === value.id); index >= 0 ? state.activities.splice(index, 1, value) : state.activities.push(value); navigate('/activities'); } else if (kind === 'task') { const value: Task = { id: id || `task-${Date.now()}`, name: String(data.get('name')), content: String(data.get('content')), target: String(data.get('target')), dueAt: String(data.get('dueAt')), fileTypes: String(data.get('fileTypes')), maxFileSizeMb: Number(data.get('maxFileSizeMb')), status: '已发布', submissions: 0 }; const index = state.tasks.findIndex((item) => item.id === value.id); index >= 0 ? state.tasks.splice(index, 1, value) : state.tasks.push(value); navigate('/tasks'); } else { state.devices.push({ id: `device-${Date.now()}`, name: String(data.get('name')), serial: String(data.get('serial')), administrator: session.displayName }); navigate('/venues'); } saveState(state); });
    root.querySelector<HTMLInputElement>('#member-file')?.addEventListener('change', (event) => { const file = (event.target as HTMLInputElement).files?.[0]; const status = root.querySelector('#member-import-status'); if (file && status) status.textContent = `${file.name} 已选择，下一步将进行格式和重复成员预检。`; });
    root.querySelectorAll<HTMLElement>('[data-export]').forEach((button) => button.addEventListener('click', () => { const kind = button.dataset.export || 'members'; const rows = kind === 'members' ? [['姓名', '成员编号', '群组'], ...state.members.map((item) => [item.name, item.memberNo, item.group])] : kind === 'tasks' ? [['任务', '目标', '截止时间'], ...state.tasks.map((item) => [item.name, item.target, item.dueAt])] : [['活动', '成员', '状态'], ...state.activities.flatMap((activity) => state.members.map((member) => [activity.name, member.name, '未签到']))]; const csv = rows.map((row) => row.map((cell) => `"${String(cell).replaceAll('"', '""')}"`).join(',')).join('\n'); const link = document.createElement('a'); link.href = URL.createObjectURL(new Blob([`\ufeff${csv}`], { type: 'text/csv;charset=utf-8' })); link.download = `qingning-${kind}-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(link.href); }));
  };
  window.addEventListener('hashchange', render); render();
}
