import { accountPanel, bindAccountPanel } from './account-panel.js';
import { feedbackHtml } from './feedback.js';
import { newestFirst } from './recent-order.js';
import { beginOperation } from './operation-feedback.js';
import { checkinPublishBlockReason } from './checkin-publish.js';
import { apiCommand } from './services/api.js';
import { createMemberWorkspaceGateway, type ManagedMember } from './services/member-workspace.js';
import type { WebSession } from './services/auth.js';

type Device = { id: string; managerId: string; name: string; uuid: string; major: number; minor: number; status: 'pending' | 'approved' | 'rejected' | 'disabled'; ownerName?: string; reviewNote?: string; reviewedAt?: string; createdAt?: string };
type Participant = { id: string; name: string; memberNo: string; groups: string[] };
type Session = { id: string; name: string; location?: string; instructions?: string; deviceId: string; groupNames: string[]; participants: Participant[]; startsAt: string; onTimeUntil: string; closesAt: string; createdAt?: string };
type CheckinRecord = { status: 'on_time' | 'late'; checkedAt: string };
type Leave = { status: 'pending' | 'approved' | 'rejected' | 'withdrawn'; reason: string; proofFileId: string; submittedAt: string; reviewedAt?: string; reviewNote?: string };
type RosterPerson = Participant & { record: CheckinRecord | null; leave: Leave | null };
type Roster = { session: Session; people: RosterPerson[]; counts: { total: number; onTime: number; late: number; approvedLeave: number; pendingLeave: number; missing: number } };

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
const dateText = (value?: string) => value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '—';
const deviceStatus = (status: Device['status']) => ({ pending: '待审核', approved: '可使用', rejected: '未通过', disabled: '已停用' }[status]);
const sessionStatus = (item: Session) => Date.now() < Date.parse(item.startsAt) ? '未开始' : Date.now() > Date.parse(item.closesAt) ? '已结束' : '进行中';
function showFormError(form: HTMLFormElement, message: string) {
  let note = form.querySelector<HTMLElement>('.checkin-form-error');
  if (!note) { note = document.createElement('p'); note.className = 'checkin-form-error'; note.setAttribute('role', 'alert'); form.insertBefore(note, form.querySelector('.modal-actions')); }
  note.textContent = message;
}

export function renderCheckinApp(root: HTMLDivElement) {
  const account = JSON.parse(sessionStorage.getItem('qingning-web-session') || 'null') as WebSession | null;
  if (!account?.hasWebAccess || !account.organizationId || !account.managerId) throw new Error('Web login is required.');
  const signedIn = account;
  const scope = { organizationId: account.organizationId, managerId: account.managerId };
  let devices: Device[] = [];
  let sessions: Session[] = [];
  let members: ManagedMember[] = [];
  let loading = true;
  let tab: 'sessions' | 'devices' = 'sessions';
  let editingDevice: Device | 'new' | null = null;
  let reviewingDevice: { device: Device; decision: 'approved' | 'rejected' } | null = null;
  let disablingDevice: Device | null = null;
  let creatingSession = false;
  let selectedSessionId = '';
  let roster: Roster | null = null;
  let rosterLoading = false;
  let rosterFilter: 'all' | 'on_time' | 'late' | 'approved_leave' | 'pending_leave' | 'missing' = 'all';
  let viewingLeaveId = '';
  let proofUrl = '';
  let proofLoading = false;
  let proofError = '';
  let error = '';
  let notice = '';
  let publishHint = '';

  const command = (name: string, input: Record<string, unknown> = {}) => apiCommand(`checkin.${name}`, { organizationId: scope.organizationId, ...input });
  const ownApprovedDevices = () => devices.filter((item) => item.managerId === scope.managerId && item.status === 'approved');
  const groupNames = () => [...new Set(members.flatMap((member) => member.groups))].sort((a, b) => a.localeCompare(b, 'zh-CN'));
  const filteredPeople = () => newestFirst(roster?.people.filter((person) => rosterFilter === 'all' || (rosterFilter === 'missing' ? !person.record && !['approved', 'pending'].includes(person.leave?.status ?? '')
    : rosterFilter === 'approved_leave' ? !person.record && person.leave?.status === 'approved'
      : rosterFilter === 'pending_leave' ? !person.record && person.leave?.status === 'pending' : person.record?.status === rosterFilter)) ?? [], (person) => person.record?.checkedAt || person.leave?.submittedAt);

  function deviceModal() {
    if (!editingDevice) return '';
    const item = editingDevice === 'new' ? null : editingDevice;
    return `<div class="modal-backdrop"><form class="modal-card checkin-modal" id="checkin-device-form" role="dialog" aria-modal="true"><div class="modal-head"><h2>${item ? '修改设备' : '登记 iBeacon 设备'}</h2><button class="icon-button" type="button" data-close-modal title="关闭设备登记窗口">×</button></div><p class="helper">设备只供你发布的签到任务使用。${signedIn.role === 'super_admin' ? '登记后即可使用。' : '提交后由超级管理员审核。'}</p><label class="field"><span>设备名称</span><input name="name" required maxlength="60" value="${esc(item?.name)}" placeholder="例如：我的随身信标"/></label><label class="field"><span>UUID</span><input name="uuid" required maxlength="36" value="${esc(item?.uuid)}" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" autocomplete="off"/></label><div class="task-form-grid"><label class="field"><span>Major</span><input name="major" required type="number" min="0" max="65535" step="1" value="${esc(item?.major ?? '')}"/></label><label class="field"><span>Minor</span><input name="minor" required type="number" min="0" max="65535" step="1" value="${esc(item?.minor ?? '')}"/></label></div>${item ? '<p class="helper">更改设备广播参数后，需要重新审核。</p>' : ''}<div class="modal-actions"><button class="secondary" type="button" data-close-modal title="取消设备登记">取消</button><button class="primary" type="submit" title="保存真实设备参数">${item ? '保存设备' : '提交登记'}</button></div></form></div>`;
  }

  function sessionModal() {
    if (!creatingSession) return '';
    const groups = groupNames();
    const approved = ownApprovedDevices();
    return `<div class="modal-backdrop"><form class="modal-card checkin-modal" id="checkin-session-form" role="dialog" aria-modal="true"><div class="modal-head"><h2>发布签到任务</h2><button class="icon-button" type="button" data-close-modal title="关闭发布窗口">×</button></div><label class="field"><span>签到名称</span><input name="name" required maxlength="100" placeholder="例如：周三上午签到"/></label><label class="field"><span>签到地点</span><input name="location" required maxlength="100" placeholder="例如：体育馆入口"/></label><label class="field"><span>签到事项（可选）</span><textarea name="instructions" maxlength="500" rows="3" placeholder="例如：集合后签到"></textarea></label><fieldset class="task-group-picker"><legend>参与群组</legend>${groups.map((group) => `<label><input type="checkbox" name="groups" value="${esc(group)}"/>${esc(group)} <small>${members.filter((member) => member.groups.includes(group)).length} 人</small></label>`).join('')}</fieldset><label class="field"><span>现场设备</span><select name="deviceId" required><option value="">请选择已审核设备</option>${approved.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('')}</select></label><div class="task-form-grid"><label class="field"><span>开始时间</span><input name="startsAt" type="datetime-local" required/></label><label class="field"><span>准时截止</span><input name="onTimeUntil" type="datetime-local" required/></label><label class="field"><span>最终截止</span><input name="closesAt" type="datetime-local" required/></label></div><p class="helper">准时截止后至最终截止前记为迟到；截止后未签到显示在名单中。参与人员以发布时的名册为准。</p><div class="modal-actions"><button class="secondary" type="button" data-close-modal title="取消发布签到任务">取消</button><button class="primary" type="submit" title="向所选群组发布真实签到任务">发布签到任务</button></div></form></div>`;
  }

  function rosterHtml() {
    if (rosterLoading) return feedbackHtml('正在读取签到名单…');
    if (!roster) return '';
    const counts = roster.counts;
    const option = (value: typeof rosterFilter, label: string) => `<option value="${value}" ${rosterFilter === value ? 'selected' : ''}>${label}</option>`;
    const personStatus = (person: RosterPerson) => person.record?.status === 'on_time' ? '准时' : person.record?.status === 'late' ? '迟到'
      : person.leave?.status === 'approved' ? '已请假' : person.leave?.status === 'pending' ? '请假待审核' : '未签到';
    return `<div class="checkin-detail"><div class="checkin-summary"><span>参与 ${counts.total}</span><span>准时 ${counts.onTime}</span><span>迟到 ${counts.late}</span><span>请假 ${counts.approvedLeave}</span><span>待审核 ${counts.pendingLeave}</span><span>未签到 ${counts.missing}</span></div>
      <label class="field checkin-roster-filter"><span>查看人员</span><select id="checkin-roster-filter" aria-label="筛选签到状态">${option('all', '全部')}${option('on_time', '准时')}${option('late', '迟到')}${option('approved_leave', '已请假')}${option('pending_leave', '请假待审核')}${option('missing', '未签到')}</select></label>
      <div class="checkin-roster"><div class="checkin-roster-row checkin-roster-head"><span>姓名 / 编号</span><span>群组</span><span>状态</span><span>签到时间</span><span>请假材料</span></div>
      ${filteredPeople().map((person) => `<div class="checkin-roster-row"><span><strong>${esc(person.name)}</strong><small>${esc(person.memberNo)}</small></span><span>${esc(person.groups.join('、'))}</span><span>${personStatus(person)}</span><span>${person.record ? esc(dateText(person.record.checkedAt)) : '—'}</span><span>${person.leave && person.leave.status !== 'withdrawn' ? `<button type="button" class="checkin-leave-open" data-leave-open="${esc(person.id)}" title="查看请假说明、证明图片与审核状态">${person.leave.status === 'pending' ? '查看并审核' : '查看申请'}</button>` : '—'}</span></div>`).join('') || `<p class="empty-inline">当前筛选没有人员。</p>`}</div></div>`;
  }

  function leaveModal() {
    const person = roster?.people.find((item) => item.id === viewingLeaveId);
    if (!person?.leave) return '';
    const leave = person.leave;
    return `<div class="modal-backdrop"><div class="modal-card checkin-leave-modal" role="dialog" aria-modal="true" aria-label="请假申请"><div class="modal-head"><h2>${esc(person.name)}的请假申请</h2><button class="icon-button" type="button" id="checkin-leave-close" title="关闭请假申请">×</button></div>
      <p class="helper">${esc(person.memberNo)} · 提交于 ${esc(dateText(leave.submittedAt))} · ${leave.status === 'pending' ? '待审核' : leave.status === 'approved' ? '已请假' : '未通过'}</p>
      <div class="checkin-leave-reason"><strong>文字说明</strong><p>${esc(leave.reason)}</p></div><div class="checkin-leave-proof"><strong>证明图片</strong>${proofLoading ? '<p>正在读取图片…</p>' : proofUrl ? `<img src="${esc(proofUrl)}" alt="请假证明图片"/>` : `<p>${esc(proofError || '图片暂时无法预览。')}</p>`}</div>
      ${leave.reviewNote ? `<p class="helper">审核说明：${esc(leave.reviewNote)}</p>` : ''}
      ${leave.status === 'pending' ? `<label class="field"><span>审核说明（可选）</span><textarea id="checkin-leave-note" maxlength="300" rows="2" placeholder="驳回时建议说明原因"></textarea></label><div class="modal-actions"><button class="secondary" type="button" data-leave-decision="rejected" title="驳回该请假申请">驳回</button><button class="primary" type="button" data-leave-decision="approved" title="批准该请假申请">批准请假</button></div>` : ''}</div></div>`;
  }

  function render() {
    const approved = ownApprovedDevices();
    const groups = groupNames();
    root.innerHTML = `<main class="person-shell checkin-page"><aside class="person-side"><a class="brand brand-link" href="#/members" data-brand-logout title="退出登录并返回扫码登录页"><img src="./assets/logo-qingningji-v1.png" alt=""/><strong>青柠集</strong></a><p class="product">任务与考勤管理</p><nav><a href="#/members">人员管理</a><a href="#/tasks">任务管理</a><a class="active" href="#/checkin">签到</a><a href="#/export">数据导出</a>${signedIn.role === 'super_admin' ? '<a href="#/applications">管理员申请</a>' : ''}<a href="#/my">我的任务</a></nav>${accountPanel(signedIn)}</aside><section class="person-main"><header class="person-head"><div><p>考勤管理</p><h1>签到</h1><span>按群组发布签到任务，成员在小程序靠近 iBeacon 后确认签到。</span></div><button class="primary" id="checkin-new" type="button" title="选择群组、时段和已审核设备，发布签到任务">发布签到任务</button></header>${error ? feedbackHtml(error, 'error') : ''}${notice ? feedbackHtml(notice, 'success') : ''}${publishHint ? feedbackHtml(publishHint) : ''}<div class="task-tabs checkin-tabs"><button id="checkin-tab-sessions" type="button" class="${tab === 'sessions' ? 'active' : ''}" title="查看签到任务及逐人结果">签到任务（${sessions.length}）</button><button id="checkin-tab-devices" type="button" class="${tab === 'devices' ? 'active' : ''}" title="登记设备并查看审核状态">设备管理（${devices.length}）</button></div>${tab === 'sessions' ? `<section class="person-list checkin-list">${loading ? feedbackHtml('正在读取签到任务…') : sessions.length ? newestFirst(sessions, (item) => item.createdAt, (item) => item.startsAt).map((item) => `<article class="checkin-session"><button class="checkin-session-toggle" type="button" data-session-open="${esc(item.id)}" aria-expanded="${selectedSessionId === item.id}" title="查看该任务的签到名单"><span><strong>${esc(item.name)}</strong><small>${esc(item.groupNames.join('、'))} · ${item.participants.length} 人</small>${item.location ? `<small>地点：${esc(item.location)}</small>` : ''}${item.instructions ? `<small>事项：${esc(item.instructions)}</small>` : ''}</span><span class="checkin-session-time">${esc(dateText(item.startsAt))} 至 ${esc(dateText(item.closesAt))}<small>准时截止 ${esc(dateText(item.onTimeUntil))}</small></span><b>${sessionStatus(item)}</b></button>${selectedSessionId === item.id ? rosterHtml() : ''}</article>`).join('') : !approved.length ? feedbackHtml('发布签到任务前，请先在「设备管理」登记 iBeacon，等待超级管理员审核。') : !groups.length ? feedbackHtml('请先在人员管理中建立群组并加入成员。') : feedbackHtml('暂无签到任务。点击「发布签到任务」开始。')}</section>` : `<section class="person-list checkin-list"><div class="checkin-device-head"><div><h2>我的设备${signedIn.role === 'super_admin' ? '与待审核设备' : ''}</h2><p>登记一次，审核通过后即可用于自己的签到任务。</p></div><button class="secondary" id="checkin-add-device" type="button" title="录入实体 iBeacon 的广播参数">登记设备</button></div>${loading ? feedbackHtml('正在读取设备…') : devices.length ? `<div class="checkin-device-grid">${newestFirst(devices, (item) => item.createdAt).map((item) => `<article class="checkin-device"><div class="checkin-device-title"><strong>${esc(item.name)}</strong><span class="checkin-badge checkin-badge--${item.status}">${deviceStatus(item.status)}</span></div><p>${esc(item.ownerName ?? '我')}登记</p><small>UUID ${esc(item.uuid)}<br/>Major ${item.major} · Minor ${item.minor}</small>${item.status === 'rejected' && item.reviewNote ? `<p class="checkin-review-note">审核意见：${esc(item.reviewNote)}</p>` : ''}<div class="checkin-device-actions">${item.managerId === scope.managerId && item.status !== 'disabled' ? `<button type="button" data-device-edit="${esc(item.id)}" title="修改设备信息；重要参数变更后需重新审核">修改</button><button type="button" data-device-disable="${esc(item.id)}" title="停用设备，已发布的签到任务将无法继续使用它">停用</button>` : ''}${signedIn.role === 'super_admin' && item.status === 'pending' ? `<button type="button" data-device-approve="${esc(item.id)}" title="审核通过后，登记管理员可以使用设备">通过</button><button type="button" data-device-reject="${esc(item.id)}" title="驳回这台设备的使用申请">驳回</button>` : ''}</div></article>`).join('')}</div>` : feedbackHtml('尚未登记设备。请先录入实体 iBeacon 的 UUID、Major 和 Minor。')}</section>`}</section>${deviceModal()}${sessionModal()}${leaveModal()}${reviewingDevice ? `<div class="modal-backdrop"><form class="modal-card" id="checkin-review-form" role="dialog" aria-modal="true"><h2>${reviewingDevice.decision === 'approved' ? '通过设备审核' : '驳回设备登记'}</h2><p>${esc(reviewingDevice.device.name)}</p><p class="helper">请核对实体设备的广播参数，再确认审核结果。</p><label class="field"><span>审核说明（可选）</span><textarea name="note" maxlength="300" rows="3"></textarea></label><div class="modal-actions"><button class="secondary" type="button" data-close-modal title="取消设备审核">取消</button><button class="primary" type="submit" title="保存设备审核结果">确认${reviewingDevice.decision === 'approved' ? '通过' : '驳回'}</button></div></form></div>` : ''}${disablingDevice ? `<div class="modal-backdrop"><div class="modal-card" role="dialog" aria-modal="true"><h2>停用设备</h2><p>停用“${esc(disablingDevice.name)}”后，关联任务将无法继续签到，已有记录保留。</p><div class="modal-actions"><button class="secondary" type="button" data-close-modal title="取消停用设备">取消</button><button class="primary danger-button" id="checkin-confirm-disable" type="button" title="确认停用这台设备">确认停用</button></div></div></div>` : ''}</main>`;
    bindAccountPanel(root, signedIn);
    root.querySelector<HTMLButtonElement>('#checkin-new')?.addEventListener('click', () => {
      publishHint = checkinPublishBlockReason({ loading, approvedDeviceCount: approved.length, groupCount: groups.length });
      if (!publishHint) creatingSession = true;
      render();
    });
    root.querySelector<HTMLButtonElement>('#checkin-tab-sessions')?.addEventListener('click', () => { tab = 'sessions'; render(); });
    root.querySelector<HTMLButtonElement>('#checkin-tab-devices')?.addEventListener('click', () => { tab = 'devices'; render(); });
    root.querySelector<HTMLButtonElement>('#checkin-add-device')?.addEventListener('click', () => { editingDevice = 'new'; render(); });
    root.querySelectorAll<HTMLElement>('[data-close-modal]').forEach((button) => button.addEventListener('click', () => { editingDevice = null; reviewingDevice = null; disablingDevice = null; creatingSession = false; render(); }));
    root.querySelectorAll<HTMLElement>('[data-device-edit]').forEach((button) => button.addEventListener('click', () => { editingDevice = devices.find((item) => item.id === button.dataset.deviceEdit) ?? null; render(); }));
    for (const decision of ['approved', 'rejected'] as const) root.querySelectorAll<HTMLElement>(`[data-device-${decision === 'approved' ? 'approve' : 'reject'}]`).forEach((button) => button.addEventListener('click', () => { const device = devices.find((item) => item.id === (decision === 'approved' ? button.dataset.deviceApprove : button.dataset.deviceReject)); if (device) { reviewingDevice = { device, decision }; render(); } }));
    root.querySelectorAll<HTMLElement>('[data-device-disable]').forEach((button) => button.addEventListener('click', () => { disablingDevice = devices.find((item) => item.id === button.dataset.deviceDisable) ?? null; render(); }));
    root.querySelectorAll<HTMLElement>('[data-session-open]').forEach((button) => button.addEventListener('click', async () => {
      const id = button.dataset.sessionOpen ?? '';
      if (selectedSessionId === id) { selectedSessionId = ''; roster = null; render(); return; }
      selectedSessionId = id; roster = null; rosterLoading = true; rosterFilter = 'all'; render();
      try { roster = await command('session-roster', { sessionId: id }) as Roster; error = ''; }
      catch (cause) { error = cause instanceof Error ? cause.message : '签到名单读取失败。'; }
      finally { rosterLoading = false; render(); }
    }));
    root.querySelector<HTMLSelectElement>('#checkin-roster-filter')?.addEventListener('change', (event) => { rosterFilter = (event.currentTarget as HTMLSelectElement).value as typeof rosterFilter; render(); });
    root.querySelector<HTMLButtonElement>('#checkin-leave-close')?.addEventListener('click', () => { viewingLeaveId = ''; proofUrl = ''; render(); });
    root.querySelectorAll<HTMLButtonElement>('[data-leave-open]').forEach((button) => button.addEventListener('click', async () => {
      const id = button.dataset.leaveOpen ?? '';
      viewingLeaveId = id; proofUrl = ''; proofError = ''; proofLoading = true; render();
      try {
        const proof = await command('leave-proof-url', { sessionId: selectedSessionId, memberProfileId: id }) as { url: string };
        if (viewingLeaveId === id) proofUrl = proof.url;
      } catch (cause) { if (viewingLeaveId === id) proofError = cause instanceof Error ? cause.message : '图片暂时无法预览。'; }
      finally { if (viewingLeaveId === id) { proofLoading = false; render(); } }
    }));
    root.querySelectorAll<HTMLButtonElement>('[data-leave-decision]').forEach((button) => button.addEventListener('click', async () => {
      const decision = button.dataset.leaveDecision;
      if (!viewingLeaveId || !['approved', 'rejected'].includes(decision ?? '')) return;
      const finish = beginOperation('正在保存请假审核结果…', button);
      try {
        await command('leave-review', { sessionId: selectedSessionId, memberProfileId: viewingLeaveId, decision, note: root.querySelector<HTMLTextAreaElement>('#checkin-leave-note')?.value ?? '' });
        roster = await command('session-roster', { sessionId: selectedSessionId }) as Roster;
        viewingLeaveId = ''; proofUrl = ''; error = ''; notice = decision === 'approved' ? '请假已批准。' : '请假已驳回。'; render();
      } catch (cause) { error = cause instanceof Error ? cause.message : '请假审核失败。'; viewingLeaveId = ''; render(); }
      finally { finish(); }
    }));
    root.querySelector<HTMLFormElement>('#checkin-device-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const input = { name: String(data.get('name') ?? '').trim(), uuid: String(data.get('uuid') ?? '').trim(), major: Number(data.get('major')), minor: Number(data.get('minor')) };
      const finish = beginOperation('正在保存设备…', form.querySelector<HTMLButtonElement>('button[type="submit"]')!);
      try {
        if (editingDevice && editingDevice !== 'new') await command('device-update', { deviceId: editingDevice.id, changes: input });
        else await command('device-register', input);
        devices = await command('devices') as Device[];
        editingDevice = null; error = ''; notice = signedIn.role === 'super_admin' ? '设备已保存。' : '设备已提交，待超级管理员审核。'; render();
      } catch (cause) { showFormError(form, cause instanceof Error ? cause.message : '设备保存失败。'); }
      finally { finish(); }
    });
    root.querySelector<HTMLFormElement>('#checkin-review-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (!reviewingDevice) return;
      const form = event.currentTarget as HTMLFormElement;
      const decision = reviewingDevice.decision;
      const finish = beginOperation('正在保存审核结果…', form.querySelector<HTMLButtonElement>('button[type="submit"]')!);
      try { await command('device-review', { deviceId: reviewingDevice.device.id, decision, note: String(new FormData(form).get('note') ?? '') }); devices = await command('devices') as Device[]; reviewingDevice = null; error = ''; notice = decision === 'approved' ? '设备审核已通过。' : '设备登记已驳回。'; render(); }
      catch (cause) { error = cause instanceof Error ? cause.message : '审核未完成。'; render(); }
      finally { finish(); }
    });
    root.querySelector<HTMLButtonElement>('#checkin-confirm-disable')?.addEventListener('click', async (event) => {
      if (!disablingDevice) return;
      const finish = beginOperation('正在停用设备…', event.currentTarget as HTMLElement);
      try { await command('device-disable', { deviceId: disablingDevice.id }); devices = await command('devices') as Device[]; disablingDevice = null; error = ''; notice = '设备已停用，历史记录仍可查看。'; render(); }
      catch (cause) { error = cause instanceof Error ? cause.message : '设备停用失败。'; render(); }
      finally { finish(); }
    });
    root.querySelector<HTMLFormElement>('#checkin-session-form')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const form = event.currentTarget as HTMLFormElement;
      const data = new FormData(form);
      const groupNames = data.getAll('groups').map(String);
      if (!groupNames.length) { showFormError(form, '请至少选择一个群组。'); return; }
      const dates = ['startsAt', 'onTimeUntil', 'closesAt'].map((key) => Date.parse(String(data.get(key) ?? '')));
      if (dates.some((value) => !Number.isFinite(value)) || dates[0] >= dates[1] || dates[1] > dates[2]) { showFormError(form, '请按顺序填写开始、准时截止和最终截止时间。'); return; }
      const input = { name: String(data.get('name') ?? ''), location: String(data.get('location') ?? ''), instructions: String(data.get('instructions') ?? ''), groupNames, deviceId: String(data.get('deviceId') ?? ''), startsAt: new Date(dates[0]).toISOString(), onTimeUntil: new Date(dates[1]).toISOString(), closesAt: new Date(dates[2]).toISOString() };
      const finish = beginOperation('正在发布签到任务…', form.querySelector<HTMLButtonElement>('button[type="submit"]')!);
      try { await command('session-create', input); sessions = await command('sessions') as Session[]; creatingSession = false; error = ''; notice = '签到任务已发布，参与人员已按当前名册保存。'; tab = 'sessions'; render(); }
      catch (cause) { showFormError(form, cause instanceof Error ? cause.message : '签到任务发布失败。'); }
      finally { finish(); }
    });
  }

  render();
  void Promise.allSettled([command('devices'), command('sessions'), createMemberWorkspaceGateway().load(scope)]).then(([deviceRows, sessionRows, roster]) => {
    if (deviceRows.status === 'fulfilled') devices = deviceRows.value as Device[];
    if (sessionRows.status === 'fulfilled') sessions = sessionRows.value as Session[];
    if (roster.status === 'fulfilled') members = roster.value.members;
    const firstFailure = [deviceRows, sessionRows, roster].find((result) => result.status === 'rejected');
    error = firstFailure?.status === 'rejected' ? firstFailure.reason instanceof Error ? firstFailure.reason.message : '部分签到数据暂时无法读取，请刷新重试。' : '';
  }).finally(() => { loading = false; render(); });
}
