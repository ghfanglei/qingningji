import type { SessionProfile } from '@qingning/shared';
import type { CoreApiClient } from '../core/api';
import { ICP_FOOTER_TEXT } from '../core/copy';
import { el, mountChildren } from '../core/dom';

export interface LoginViewHandle {
  destroy: () => void;
}

export function mountLoginView(
  container: HTMLElement,
  api: CoreApiClient,
  onSuccess: (sessionToken: string, sessionProfile?: SessionProfile) => void
): LoginViewHandle {
  let pollTimer: number | null = null;
  let destroyed = false;
  let activeTab: 'password' | 'qr' = 'password';

  const tabPasswordBtn = el(
    'button',
    { type: 'button', className: 'qn-segmented-item is-active' },
    ['密码登录']
  ) as HTMLButtonElement;
  const tabQrBtn = el('button', { type: 'button', className: 'qn-segmented-item' }, [
    '微信扫码',
  ]) as HTMLButtonElement;

  const accountInput = el('input', {
    type: 'text',
    className: 'qn-input',
    placeholder: '请输入账号',
    autocomplete: 'username',
  }) as HTMLInputElement;

  const passwordInput = el('input', {
    type: 'password',
    className: 'qn-input',
    placeholder: '请输入密码',
    autocomplete: 'current-password',
  }) as HTMLInputElement;

  const pwdErrorText = el('div', { className: 'qn-text-danger' });

  const submitPwdBtn = el(
    'button',
    { type: 'submit', className: 'qn-btn-primary qn-btn-block' },
    ['登录']
  ) as HTMLButtonElement;

  const passwordForm = el('form', { className: 'qn-stack qn-mt-md' }, [
    el('label', { className: 'qn-field' }, ['账号', accountInput]),
    el('label', { className: 'qn-field' }, ['密码', passwordInput]),
    pwdErrorText,
    submitPwdBtn,
  ]);

  const statusText = el('p', { className: 'qn-secondary' }, ['正在生成二维码…']);
  const codeBox = el('div', { className: 'qn-qr-box' });
  const refreshBtn = el('button', { type: 'button', className: 'qn-btn-ghost qn-btn-sm' }, [
    '刷新二维码',
  ]);

  const qrPanel = el('div', { className: 'qn-qr-panel qn-hidden' }, [
    codeBox,
    statusText,
    el('div', { className: 'qn-mt-md' }, [refreshBtn]),
  ]);

  const card = el('section', { className: 'qn-login-card' }, [
    el('div', { className: 'qn-row qn-mb-sm' }, [
      el('span', { className: 'qn-brand-mark' }),
      el('h1', { className: 'qn-title' }, ['青柠集']),
    ]),
    el('p', { className: 'qn-secondary qn-mb-md' }, ['登录账号进入教学与班级工作台']),
    el('div', { className: 'qn-segmented qn-segmented-full' }, [tabPasswordBtn, tabQrBtn]),
    passwordForm,
    qrPanel,
  ]);

  const page = el('div', { className: 'qn-login-page' }, [
    el('main', { className: 'qn-login-main' }, [card]),
    el('footer', { className: 'qn-footer' }, [ICP_FOOTER_TEXT]),
  ]);

  function stopPolling() {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function syncTabs() {
    tabPasswordBtn.className = `qn-segmented-item${activeTab === 'password' ? ' is-active' : ''}`;
    tabQrBtn.className = `qn-segmented-item${activeTab === 'qr' ? ' is-active' : ''}`;
    passwordForm.classList.toggle('qn-hidden', activeTab !== 'password');
    qrPanel.classList.toggle('qn-hidden', activeTab !== 'qr');
    if (activeTab === 'qr') {
      void startChallenge();
    } else {
      stopPolling();
    }
  }

  async function startChallenge() {
    stopPolling();
    statusText.textContent = '正在生成二维码…';
    mountChildren(codeBox, []);

    try {
      const challenge = await api.startWebLogin();
      if (destroyed || activeTab !== 'qr') return;

      if (challenge.qrCodeDataUrl) {
        mountChildren(codeBox, [
          el('img', {
            src: challenge.qrCodeDataUrl,
            alt: '微信扫码登录',
            className: 'qn-qr-img',
          }),
        ]);
      } else {
        mountChildren(codeBox, [
          el('div', { className: 'qn-muted qn-mb-sm' }, ['在小程序「我的」输入确认码']),
          el('div', { className: 'qn-mono-code' }, [challenge.challengeId]),
        ]);
      }

      statusText.textContent = '请使用微信扫码确认登录';

      pollTimer = window.setInterval(async () => {
        if (destroyed || activeTab !== 'qr') return;
        try {
          const res = await api.pollWebLogin({
            challengeId: challenge.challengeId,
            verifier: challenge.verifier,
          });
          const token = res.token ?? res.sessionToken;
          if (res.status === 'confirmed' && token) {
            stopPolling();
            onSuccess(token, res.sessionProfile);
          }
        } catch (err) {
          stopPolling();
          statusText.textContent = err instanceof Error ? err.message : '二维码已失效，请刷新';
        }
      }, 2000);
    } catch (err) {
      statusText.textContent = err instanceof Error ? err.message : '无法连接登录服务';
    }
  }

  tabPasswordBtn.addEventListener('click', () => {
    activeTab = 'password';
    syncTabs();
  });

  tabQrBtn.addEventListener('click', () => {
    activeTab = 'qr';
    syncTabs();
  });

  passwordForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const accountNo = accountInput.value.trim();
    const password = passwordInput.value;
    if (!accountNo || !password) {
      pwdErrorText.textContent = '请输入账号和密码';
      return;
    }

    pwdErrorText.textContent = '';
    submitPwdBtn.disabled = true;
    submitPwdBtn.textContent = '登录中…';
    try {
      const res = await api.loginByPassword({ accountNo, password });
      if (!destroyed) {
        onSuccess(res.token, res.sessionProfile);
      }
    } catch (err) {
      pwdErrorText.textContent = err instanceof Error ? err.message : '账号或密码错误';
    } finally {
      submitPwdBtn.disabled = false;
      submitPwdBtn.textContent = '登录';
    }
  });

  refreshBtn.addEventListener('click', () => {
    void startChallenge();
  });

  mountChildren(container, [page]);
  syncTabs();

  return {
    destroy() {
      destroyed = true;
      stopPolling();
      page.remove();
    },
  };
}
