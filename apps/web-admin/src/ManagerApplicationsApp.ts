import { accountPanel, bindAccountPanel } from './account-panel.js';
import { feedbackHtml } from './feedback.js';
import { newestFirst } from './recent-order.js';
import { beginOperation } from './operation-feedback.js';
import { apiCommand } from './services/api.js';
import type { WebSession } from './services/auth.js';

type Application = { id: string; userId: string; applicantName: string; memberNo?: string; rosterClaimed?: boolean; purpose: string; status: 'pending' | 'approved' | 'rejected' | 'revoked'; createdAt: string; permissionCodes?: string[] };
type AdminGrant = { id: string; userId: string; displayName: string; permissionCodes: string[]; effectiveFrom: string };
const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[char] || char));
const statusText = (status: Application['status']) => status === 'pending' ? '待审核' : status === 'approved' ? '已通过' : status === 'revoked' ? '授权已撤销' : '已驳回';

export function renderManagerApplicationsApp(root: HTMLDivElement) {
  const session = JSON.parse(sessionStorage.getItem('qingning-web-session') || 'null') as WebSession | null;
  if (!session?.hasWebAccess || session.role !== 'super_admin') { root.innerHTML = feedbackHtml('只有超级管理员可以管理管理员申请。', 'error'); return; }
  let applications: Application[] = [];
  let adminGrants: AdminGrant[] = [];
  let selected: Application | undefined;
  let selectedGrant: AdminGrant | undefined;
  let selectedGrantName = '';
  let decision: 'approved' | 'rejected' = 'approved';
  let loading = true;
  let error = '';
  let notice = '';
  const scope = { organizationId: session.organizationId };
  const activeGrantFor = (application: Application) => adminGrants.find((grant) => grant.userId === application.userId);

  function render() {
    root.innerHTML = `<main class="person-shell applications-page"><aside class="person-side"><a class="brand brand-link" href="#/members" data-brand-logout title="退出登录并返回扫码登录页"><img src="./assets/logo-qingningji-v1.png" alt=""/><strong>青柠集</strong></a><p class="product">任务与考勤管理</p><nav><a href="#/members">人员管理</a><a href="#/tasks">任务管理</a><a href="#/checkin">签到</a><a href="#/export">数据导出</a><a class="active" href="#/applications">管理员申请</a><a href="#/my">我的任务</a></nav>${accountPanel(session!)}</aside><section class="person-main"><header class="person-head"><div><p>权限管理</p><h1>管理员申请</h1><span>审核本组织成员的管理权限申请。</span></div></header>${error ? feedbackHtml(error, 'error') : ''}${notice ? feedbackHtml(notice, 'success') : ''}<section class="person-list applications-list"><h2>申请记录</h2>${loading ? feedbackHtml('正在读取管理员申请…') : applications.length ? `<div class="person-table"><div class="person-row person-table-head"><span>申请人</span><span>申请用途</span><span>申请时间</span><span>状态</span><span>授权模块</span><span>操作</span></div>${newestFirst(applications, (item) => item.createdAt).map((item) => `<div class="person-row"><strong>${esc(item.applicantName)}<small>${item.rosterClaimed === false ? '未认领名册 · ' : ''}${esc(item.memberNo || '未提供编号')}</small></strong><span>${esc(item.purpose)}</span><span>${esc(new Date(item.createdAt).toLocaleString('zh-CN'))}</span><span>${statusText(item.status)}</span><span>${(item.permissionCodes ?? []).map((code) => code === 'member.manage' ? '人员' : code === 'task.manage' ? '任务' : esc(code)).join('、') || '—'}</span><span class="person-actions">${item.status === 'pending' ? `<button type="button" data-approve="${esc(item.id)}" title="核对授权模块后通过申请">通过</button><button type="button" data-reject="${esc(item.id)}" title="驳回这条管理员申请">驳回</button>` : item.status === 'approved' && activeGrantFor(item) ? `<button type="button" data-revoke="${esc(activeGrantFor(item)!.id)}" title="撤销这条申请生效的管理员授权">撤销授权</button>` : '—'}</span></div>`).join('')}</div>` : feedbackHtml('暂无管理员申请。')}</section><section class="person-list applications-list"><h2>已授权管理员</h2>${loading ? feedbackHtml('正在读取授权…') : adminGrants.length ? `<div class="person-table">${newestFirst(adminGrants, (grant) => grant.effectiveFrom).map((grant) => `<div class="person-row"><strong>${esc(grant.displayName)}</strong><span>${esc(grant.userId)}</span><span>${esc(grant.effectiveFrom)}</span><span>生效中</span><span>${grant.permissionCodes.map((code) => code === 'member.manage' ? '人员' : code === 'task.manage' ? '任务' : esc(code)).join('、')}</span><span><button type="button" data-revoke="${esc(grant.id)}" title="停用此管理员授权">停用</button></span></div>`).join('')}</div>` : feedbackHtml('暂无普通管理员授权。')}</section></section>${selected ? `<div class="modal-backdrop"><form class="modal-card person-confirm" id="application-review" role="dialog" aria-modal="true"><h2>${decision === 'approved' ? '通过管理员申请' : '驳回管理员申请'}</h2><p>${esc(selected.applicantName)}：${esc(selected.purpose)}</p>${selected.rosterClaimed === false ? `<p class="application-unclaimed">申请人未认领本组织名册，姓名和编号由本人填写。请先核验身份与管理职责。</p>` : ''}${decision === 'approved' ? `<p>通过后可管理本人工作空间中的人员和任务，不能管理其他管理员的名册。</p>` : '<p>驳回后不会发放管理权限，申请人可重新提交。</p>'}<div class="modal-actions"><button type="button" class="secondary" id="cancel-application-review">取消</button><button type="submit" class="primary">确认${decision === 'approved' ? '通过' : '驳回'}</button></div></form></div>` : ''}${selectedGrant ? `<div class="modal-backdrop"><section class="modal-card person-confirm" role="dialog" aria-modal="true"><h2>撤销管理员授权</h2><p>确认撤销 ${esc(selectedGrantName)} 的管理权限？撤销后，该账号不能继续管理本组织的人员和任务；已有记录保留。</p><div class="modal-actions"><button type="button" class="secondary" id="cancel-revoke">取消</button><button type="button" class="primary" id="confirm-revoke">确认撤销</button></div></section></div>` : ''}</main>`;
    bindAccountPanel(root, session!);
    root.querySelectorAll<HTMLButtonElement>('[data-approve]').forEach((button) => button.addEventListener('click', () => { selected = applications.find((item) => item.id === button.dataset.approve); decision = 'approved'; render(); }));
    root.querySelectorAll<HTMLButtonElement>('[data-reject]').forEach((button) => button.addEventListener('click', () => { selected = applications.find((item) => item.id === button.dataset.reject); decision = 'rejected'; render(); }));
    root.querySelectorAll<HTMLButtonElement>('[data-revoke]').forEach((button) => button.addEventListener('click', () => { selectedGrant = adminGrants.find((grant) => grant.id === button.dataset.revoke); selectedGrantName = selectedGrant?.displayName ?? ''; render(); }));
    root.querySelector<HTMLButtonElement>('#cancel-revoke')?.addEventListener('click', () => { selectedGrant = undefined; render(); });
    root.querySelector<HTMLButtonElement>('#confirm-revoke')?.addEventListener('click', async (event) => {
      const grant = selectedGrant; if (!grant) return;
      const finish = beginOperation('正在撤销管理员授权…', event.currentTarget as HTMLButtonElement);
      try { await apiCommand('manager-applications.revoke', { ...scope, grantId: grant.id }); [applications, adminGrants] = await Promise.all([apiCommand('manager-applications.list', scope), apiCommand('manager-applications.admins', scope)]) as [Application[], AdminGrant[]]; notice = '管理员授权已撤销。'; error = ''; }
      catch (cause) { error = cause instanceof Error ? cause.message : '停用失败，请重试。'; }
      finally { finish(); selectedGrant = undefined; render(); }
    });
    root.querySelector<HTMLButtonElement>('#cancel-application-review')?.addEventListener('click', () => { selected = undefined; render(); });
    root.querySelector<HTMLFormElement>('#application-review')?.addEventListener('submit', async (event) => {
      event.preventDefault();
      const application = selected; if (!application) return;
      const form = event.currentTarget as HTMLFormElement;
      const permissionCodes = decision === 'approved' ? ['member.manage', 'task.manage'] : [];

      const finish = beginOperation('正在审核并核对管理员授权…', form.querySelector<HTMLButtonElement>('button[type="submit"]') ?? undefined);
      try {
        await apiCommand('manager-applications.review', { ...scope, applicationId: application.id, decision, permissionCodes });
        [applications, adminGrants] = await Promise.all([apiCommand('manager-applications.list', scope), apiCommand('manager-applications.admins', scope)]) as [Application[], AdminGrant[]];
        notice = `${application.applicantName}的申请已${decision === 'approved' ? '通过，管理权限已生效' : '驳回'}。`;
        error = '';
      } catch (cause) { error = cause instanceof Error ? cause.message : '审核失败，请重试。'; }
      finally { finish(); selected = undefined; render(); }
    });
  }

  render();
  void Promise.all([apiCommand('manager-applications.list', scope), apiCommand('manager-applications.admins', scope)]).then(([items, grants]) => { applications = items as Application[]; adminGrants = grants as AdminGrant[]; error = ''; }).catch((cause) => { error = cause instanceof Error ? cause.message : '管理员申请读取失败。'; }).finally(() => { loading = false; render(); });
}
