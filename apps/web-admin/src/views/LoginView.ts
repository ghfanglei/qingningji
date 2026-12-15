import { QINGNING_UI_TOKENS, type SessionProfile } from '@qingning/shared';
import type { CoreApiClient } from '../core/api';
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

  const tabPasswordBtn = el('button', { type: 'button' }, ['账号密码登录']) as HTMLButtonElement;
  const tabQrBtn = el('button', { type: 'button' }, ['小程序扫码登录']) as HTMLButtonElement;

  const accountInput = el('input', {
    type: 'text',
    placeholder: '学号 / 工号 / 管理员账号',
    autocomplete: 'username',
    style: `width: 100%; padding: 10px 12px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 8px; box-sizing: border-box; font-size: 14px;`,
  }) as HTMLInputElement;

  const passwordInput = el('input', {
    type: 'password',
    placeholder: '请输入登录密码（学生初始密码为学号后 6 位）',
    autocomplete: 'current-password',
    style: `width: 100%; padding: 10px 12px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 8px; box-sizing: border-box; font-size: 14px;`,
  }) as HTMLInputElement;

  const pwdErrorText = el('div', {
    style: 'min-height: 18px; font-size: 12px; color: #b91c1c; text-align: left;',
  });

  const submitPwdBtn = el(
    'button',
    {
      type: 'submit',
      style: `width: 100%; padding: 10px 16px; border: none; border-radius: 8px; background: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; color: #ffffff; font-size: 14px; font-weight: 600; cursor: pointer;`,
    },
    ['登录工作台']
  ) as HTMLButtonElement;

  const passwordForm = el(
    'form',
    { style: 'display: grid; gap: 12px; margin-top: 16px; text-align: left;' },
    [
      el('label', { style: 'display: grid; gap: 6px; font-size: 13px;' }, [
        el('span', { style: 'font-weight: 600;' }, ['账号']),
        accountInput,
      ]),
      el('label', { style: 'display: grid; gap: 6px; font-size: 13px;' }, [
        el('span', { style: 'font-weight: 600;' }, ['密码']),
        passwordInput,
      ]),
      pwdErrorText,
      submitPwdBtn,
    ]
  );

  const statusText = el(
    'p',
    {
      style: `margin: 12px 0 0; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};`,
    },
    ['正在生成登录码...']
  );

  const codeBox = el('div', {
    style:
      'margin: 16px auto; width: 220px; min-height: 220px; display: flex; flex-direction: column; align-items: center; justify-content: center; border: 1px dashed #cfe0d6; border-radius: 10px; background: #f8fbf9; padding: 12px; box-sizing: border-box;',
  });

  const refreshBtn = el(
    'button',
    {
      type: 'button',
      style: `margin-top: 14px; padding: 8px 18px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; cursor: pointer; font-size: 13px;`,
    },
    ['刷新登录码']
  );

  const qrPanel = el('div', { style: 'display: none;' }, [codeBox, statusText, refreshBtn]);

  const card = el(
    'section',
    {
      style: `max-width: 440px; margin: 48px auto; background: #ffffff; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 12px; padding: 28px 24px; text-align: center;`,
    },
    [
      el(
        'h2',
        {
          style: `margin: 0 0 8px; font-size: 20px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
        },
        ['青柠集统一登录']
      ),
      el(
        'p',
        {
          style: `margin: 0 0 16px; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; line-height: 1.6;`,
        },
        ['支持管理员、授课教师与学生登录；系统将根据身份与授权自动进入对应工作台。']
      ),
      el(
        'div',
        {
          style: `display: grid; grid-template-columns: 1fr 1fr; gap: 6px; padding: 4px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; border-radius: 8px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border};`,
        },
        [tabPasswordBtn, tabQrBtn]
      ),
      passwordForm,
      qrPanel,
    ]
  );

  function stopPolling() {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function syncTabs() {
    const activeStyle = `padding: 8px 10px; border-radius: 6px; border: none; background: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; color: #ffffff; font-size: 13px; font-weight: 600; cursor: pointer;`;
    const idleStyle = `padding: 8px 10px; border-radius: 6px; border: none; background: transparent; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; font-size: 13px; cursor: pointer;`;

    tabPasswordBtn.setAttribute('style', activeTab === 'password' ? activeStyle : idleStyle);
    tabQrBtn.setAttribute('style', activeTab === 'qr' ? activeStyle : idleStyle);

    passwordForm.style.display = activeTab === 'password' ? 'grid' : 'none';
    qrPanel.style.display = activeTab === 'qr' ? 'block' : 'none';

    if (activeTab === 'qr') {
      void startChallenge();
    } else {
      stopPolling();
    }
  }

  async function startChallenge() {
    stopPolling();
    statusText.textContent = '正在获取登录码...';
    codeBox.innerHTML = '';

    try {
      const challenge = await api.startWebLogin();
      if (destroyed || activeTab !== 'qr') return;

      if (challenge.qrCodeDataUrl) {
        const img = el('img', {
          src: challenge.qrCodeDataUrl,
          alt: '微信小程序登录码',
          style: 'width: 192px; height: 192px; display: block;',
        });
        mountChildren(codeBox, [img]);
      } else {
        mountChildren(codeBox, [
          el('div', { style: 'font-size: 12px; color: #5f7367; margin-bottom: 6px;' }, [
            '登录确认码（在小程序「我的」输入）',
          ]),
          el(
            'div',
            {
              style: `font-family: monospace; font-size: 15px; font-weight: 700; word-break: break-all; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
            },
            [challenge.challengeId]
          ),
        ]);
      }

      statusText.textContent = '等待小程序确认授权...';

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
          statusText.textContent =
            err instanceof Error ? err.message : '登录校验失败，请刷新重试';
        }
      }, 2000);
    } catch (err) {
      statusText.textContent =
        err instanceof Error ? `无法连接登录服务：${err.message}` : '无法连接登录服务';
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
    submitPwdBtn.textContent = '登录中...';

    try {
      const res = await api.loginByPassword({ accountNo, password });
      if (!destroyed) {
        onSuccess(res.token, res.sessionProfile);
      }
    } catch (err) {
      pwdErrorText.textContent = err instanceof Error ? err.message : '登录失败，请重试';
    } finally {
      submitPwdBtn.disabled = false;
      submitPwdBtn.textContent = '登录工作台';
    }
  });

  refreshBtn.addEventListener('click', () => {
    void startChallenge();
  });

  mountChildren(container, [card]);
  syncTabs();

  return {
    destroy() {
      destroyed = true;
      stopPolling();
      card.remove();
    },
  };
}
