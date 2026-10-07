import { legalNotice } from './legal.js';
import { beginOperation } from './operation-feedback.js';
import { apiCommand } from './services/api.js';
import { webSessionFromResponse } from './services/auth.js';

type OrganizationOption = { id: string; name: string };
export type MemberOrganization = OrganizationOption & { memberName: string; memberNo: string; applicationStatus: string; memberWorkspaces?: Array<{ id: string; managerId: string; memberNo: string; groups: string[] }> };
export type AccountApplication = { organizationId: string; organizationName: string; status: string; rosterClaimed: boolean; createdAt?: string; reviewedAt?: string; revokedAt?: string };
export type AccountIdentity = {
  userId: string;
  displayName?: string;
  organizations: Array<OrganizationOption & { role: 'admin' | 'super_admin'; permissions: string[]; displayName: string }>;
  memberOrganizations: MemberOrganization[];
  accountApplications: AccountApplication[];
  availableOrganizations: OrganizationOption[];
};

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));
const statusText = (status: string) => status === 'pending' ? '待超级管理员审核' : status === 'approved' ? '已通过' : status === 'rejected' ? '未通过' : status === 'revoked' ? '管理员授权已撤销' : status;
const applicationTime = (item: AccountApplication) => {
  const [label, value] = item.status === 'revoked' && item.revokedAt ? ['撤销时间', item.revokedAt]
    : item.status !== 'pending' && item.reviewedAt ? ['审核时间', item.reviewedAt]
    : ['申请时间', item.createdAt];
  if (!value || Number.isNaN(Date.parse(value))) return '';
  const formatted = new Intl.DateTimeFormat('zh-CN', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(value));
  return `<small>${label}：${esc(formatted)}</small>`;
};

export function renderAccessApp(root: HTMLDivElement, identity: AccountIdentity): void {
  const first = identity.memberOrganizations?.[0];
  const applications = identity.accountApplications ?? [];
  const organizations = identity.availableOrganizations ?? [];
  const organizationOptions = organizations.map((item) => `<option value="${esc(item.id)}" ${item.id === first?.id ? 'selected' : ''}>${esc(item.name)}</option>`).join('');
  const applicationHistory = applications.length ? `<div class="access-history"><h3>我的申请</h3>${applications.map((item) => `<p>${esc(item.organizationName)} · ${esc(statusText(item.status))}${item.rosterClaimed ? '' : ' · 未认领名册'}${applicationTime(item)}</p>`).join('')}</div>` : '';
  root.innerHTML = `<main class="access-shell"><header class="access-top"><img src="./assets/logo-qingningji-v1.png" alt=""/><strong>青柠集</strong><button type="button" class="secondary" id="access-logout" title="退出当前微信网页登录">退出登录</button></header><section class="access-content"><p class="eyebrow">微信身份已确认</p><h1>${first ? `你好，${esc(first.memberName)}` : '欢迎使用青柠集'}</h1><p class="access-lead">${first ? '已登录普通用户账号。任务提交与考勤可在青柠集小程序中使用。' : '微信账号已建立。找不到名册也能继续登录，并可申请管理员权限。'}</p><div class="access-tabs" role="tablist" aria-label="账号操作"><button type="button" role="tab" id="tab-claim" aria-controls="panel-claim" aria-selected="true">认领身份</button><button type="button" role="tab" id="tab-apply" aria-controls="panel-apply" aria-selected="false">申请管理员</button></div><section class="access-card" id="panel-claim" role="tabpanel" aria-labelledby="tab-claim"><h2>认领学生或员工身份</h2><p>填写名册中的姓名和学号或工号，无需组织编号。认领失败不影响当前登录。</p><form id="access-claim"><label class="field"><span>姓名</span><input name="name" required value="${esc(first?.memberName ?? '')}" autocomplete="name"/></label><label class="field"><span>学号或工号</span><input name="memberNo" required value="${esc(first?.memberNo ?? '')}"/></label><button class="primary" type="submit">查找并认领</button></form><div id="claim-choice" hidden><p>找到多个同名同号的组织，请选择要认领的组织：</p><label class="field"><span>组织名称</span><select id="claim-organization"></select></label><button class="primary" type="button" id="claim-confirm">确认认领</button></div><p class="access-note">名册中没有你的信息时，可联系管理员添加，或切换到“申请管理员”。</p></section><section class="access-card" id="panel-apply" role="tabpanel" aria-labelledby="tab-apply" hidden><h2>申请管理员权限</h2><p>选择组织并填写管理用途，由该组织超级管理员审核。未认领名册的申请会明确标记。</p><p class="access-fee-notice">审核通过后，部分管理功能可能需要付费开通；届时会另行说明费用，由你决定是否使用。</p>${organizations.length ? `<form id="access-application"><label class="field"><span>组织名称</span><select name="organizationId" required>${organizationOptions}</select></label><label class="field"><span>姓名</span><input name="applicantName" required maxlength="40" value="${esc(first?.memberName ?? '')}" autocomplete="name"/></label><label class="field"><span>学号或工号（如有）</span><input name="memberNo" maxlength="64" value="${esc(first?.memberNo ?? '')}"/></label><label class="field"><span>管理用途</span><textarea name="purpose" minlength="4" maxlength="300" required placeholder="例如：负责班级任务与考勤管理"></textarea></label><label class="access-fee-check"><input type="checkbox" name="feeAcknowledged" required/><span>我已了解：管理员功能可能需要付费开通</span></label><button class="primary" type="submit">提交申请</button></form>` : '<p>当前没有可申请的组织，请联系组织负责人。</p>'}${applicationHistory}</section><div class="access-actions"><button class="secondary" type="button" id="access-refresh" title="重新读取名册认领和管理权限状态">刷新身份与权限</button></div><div id="access-feedback" role="status" aria-live="polite"></div></section><footer class="access-legal">${legalNotice}</footer></main>`;
  const feedback = root.querySelector<HTMLElement>('#access-feedback')!;
  const claimForm = root.querySelector<HTMLFormElement>('#access-claim')!;
  const claimChoice = root.querySelector<HTMLElement>('#claim-choice')!;
  const showTab = (tab: 'claim' | 'apply') => {
    for (const name of ['claim', 'apply'] as const) {
      root.querySelector<HTMLElement>(`#panel-${name}`)!.hidden = name !== tab;
      root.querySelector<HTMLElement>(`#tab-${name}`)!.setAttribute('aria-selected', String(name === tab));
    }
    feedback.textContent = '';
  };
  root.querySelector<HTMLButtonElement>('#tab-claim')!.addEventListener('click', () => showTab('claim'));
  root.querySelector<HTMLButtonElement>('#tab-apply')!.addEventListener('click', () => showTab('apply'));
  async function claim(organizationId: string, trigger: HTMLButtonElement) {
    const fields = new FormData(claimForm);
    const finish = beginOperation('正在认领身份…', trigger);
    let claimed = false;
    try {
      await apiCommand('account.claim', { organizationId, name: String(fields.get('name') ?? '').trim(), memberNo: String(fields.get('memberNo') ?? '').trim() });
      claimed = true;
      const updated = await apiCommand('auth/me', {}) as AccountIdentity;
      const session = webSessionFromResponse(updated);
      if (session) {
        sessionStorage.setItem('qingning-web-session', JSON.stringify(session));
        location.hash = '/members';
        location.reload();
        return;
      }
      location.hash = '/my';
      location.reload();
    } catch (error) { feedback.textContent = claimed ? '身份已认领，但账号状态读取失败，请点击“刷新身份与权限”。' : error instanceof Error ? error.message : '认领失败，请核对信息。'; }
    finally { finish(); }
  }
  claimForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    claimChoice.hidden = true;
    const fields = new FormData(claimForm);
    const trigger = claimForm.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    const finish = beginOperation('正在查找名册…', trigger);
    try {
      const options = await apiCommand('account.claim-options', { name: String(fields.get('name') ?? '').trim(), memberNo: String(fields.get('memberNo') ?? '').trim() }) as OrganizationOption[];
      if (options.length === 0) { feedback.textContent = '名册中没有匹配记录。你仍可登录，也可切换到“申请管理员”。'; return; }
      if (options.length === 1) { finish(); await claim(options[0].id, trigger); return; }
      root.querySelector<HTMLSelectElement>('#claim-organization')!.innerHTML = options.map((item) => `<option value="${esc(item.id)}">${esc(item.name)}</option>`).join('');
      claimChoice.hidden = false;
      feedback.textContent = '请选择要认领的组织。';
    } catch (error) { feedback.textContent = error instanceof Error ? error.message : '名册查询失败，请重试。'; }
    finally { finish(); }
  });
  claimForm.addEventListener('input', () => { claimChoice.hidden = true; });
  root.querySelector<HTMLButtonElement>('#claim-confirm')!.addEventListener('click', (event) => {
    void claim(root.querySelector<HTMLSelectElement>('#claim-organization')!.value, event.currentTarget as HTMLButtonElement);
  });
  root.querySelector<HTMLFormElement>('#access-application')?.addEventListener('submit', async (event) => {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const fields = new FormData(form);
    const purpose = String(fields.get('purpose') ?? '').trim();
    if (purpose.length < 4) { feedback.textContent = '请填写至少 4 个字的管理用途。'; return; }
    const finish = beginOperation('正在提交管理员申请…', form.querySelector<HTMLButtonElement>('button[type="submit"]')!);
    try {
      await apiCommand('manager-applications.submit', { organizationId: String(fields.get('organizationId') ?? ''), applicantName: String(fields.get('applicantName') ?? '').trim(), memberNo: String(fields.get('memberNo') ?? '').trim(), purpose, feeAcknowledged: fields.get('feeAcknowledged') === 'on' });
      location.hash = '/my';
      location.reload();
    } catch (error) { feedback.textContent = error instanceof Error ? error.message : '申请提交失败，请重试。'; }
    finally { finish(); }
  });
  root.querySelector<HTMLButtonElement>('#access-refresh')!.addEventListener('click', () => location.reload());
  root.querySelector<HTMLButtonElement>('#access-logout')!.addEventListener('click', async (event) => {
    const finish = beginOperation('正在退出登录…', event.currentTarget as HTMLButtonElement);
    try { await apiCommand('auth/logout', {}); location.hash = '/members'; location.reload(); }
    catch (error) { feedback.textContent = error instanceof Error ? error.message : '退出失败，请重试。'; }
    finally { finish(); }
  });
}
