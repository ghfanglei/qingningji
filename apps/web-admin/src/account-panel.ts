import { legalNotice } from './legal.js';
import { beginOperation } from './operation-feedback.js';
import { apiCommand } from './services/api.js';
import { memberNoText, type WebSession } from './services/auth.js';

const esc = (value: unknown) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[char] || char));

export function accountPanel(session: WebSession): string {
  const rosterNumber = memberNoText(session);
  return `<div class="person-side-bottom"><div class="person-account"><strong>${esc(session.displayName)}</strong><small>${esc(session.organizationName)} · ${session.role === 'super_admin' ? '超级管理员' : '管理员'}</small>${rosterNumber ? `<small>${esc(rosterNumber)}</small>` : ''}<div class="person-account-actions"><button type="button" data-account-edit title="修改当前管理账号的显示名称">修改</button><button type="button" data-account-logout title="退出当前管理账号">退出</button></div></div><footer class="person-side-legal">${legalNotice}</footer></div>`;
}

export function bindAccountPanel(root: HTMLElement, session: WebSession): void {
  const signOut = async (event: Event) => {
    event.preventDefault();
    const finish = beginOperation('正在退出登录…', event.currentTarget as HTMLElement);
    try {
      await apiCommand('auth/logout', {});
      sessionStorage.removeItem('qingning-web-session');
      location.hash = '/members';
      location.reload();
    } catch (error) {
      const message = document.createElement('div');
      message.className = 'feedback feedback--error';
      message.setAttribute('role', 'alert');
      message.textContent = error instanceof Error ? error.message : '退出失败，请重试。';
      root.querySelector('.person-main')?.prepend(message);
    } finally { finish(); }
  };
  root.querySelector('[data-account-logout]')?.addEventListener('click', signOut);
  root.querySelector('[data-brand-logout]')?.addEventListener('click', signOut);
  root.querySelector<HTMLButtonElement>('[data-account-edit]')?.addEventListener('click', () => {
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `<form class="modal-card person-confirm" role="dialog" aria-modal="true"><h2>修改账号显示名称</h2><p>此名称显示在管理端，不修改人员名册中的姓名。</p><label class="field"><span>显示名称</span><input name="displayName" maxlength="30" required value="${esc(session.displayName)}"/></label><p class="account-edit-error" role="alert" hidden></p><div class="modal-actions"><button type="button" class="secondary" data-cancel>取消</button><button type="submit" class="primary">保存</button></div></form>`;
    root.append(backdrop);
    const input = backdrop.querySelector<HTMLInputElement>('input')!;
    input.focus(); input.select();
    backdrop.querySelector<HTMLButtonElement>('[data-cancel]')!.addEventListener('click', () => backdrop.remove());
    backdrop.querySelector<HTMLFormElement>('form')!.addEventListener('submit', async (submitEvent) => {
      submitEvent.preventDefault();
      const message = backdrop.querySelector<HTMLElement>('.account-edit-error')!;
      const name = input.value.trim();
      if (!name || name.length > 30) { message.textContent = '请输入 1 到 30 个字符的显示名称。'; message.hidden = false; return; }
      const finish = beginOperation('正在保存账号名称…', backdrop.querySelector<HTMLButtonElement>('button[type="submit"]')!);
      try {
        const result = await apiCommand('account.update', { displayName: name }) as { displayName: string };
        session.displayName = result.displayName;
        sessionStorage.setItem('qingning-web-session', JSON.stringify(session));
        root.querySelector<HTMLElement>('.person-account strong')!.textContent = result.displayName;
        backdrop.remove();
      } catch (error) { message.textContent = error instanceof Error ? error.message : '保存失败，请重试。'; message.hidden = false; }
      finally { finish(); }
    });
  });
}
