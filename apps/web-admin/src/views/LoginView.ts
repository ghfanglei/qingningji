import { QINGNING_UI_TOKENS } from '@qingning/shared';
import type { CoreApiClient } from '../core/api';
import { el, mountChildren } from '../core/dom';

export interface LoginViewHandle {
  destroy: () => void;
}

export function mountLoginView(
  container: HTMLElement,
  api: CoreApiClient,
  onSuccess: (sessionToken: string) => void
): LoginViewHandle {
  let pollTimer: number | null = null;
  let destroyed = false;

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
        ['管理员 / 教师扫码登录']
      ),
      el(
        'p',
        {
          style: `margin: 0; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; line-height: 1.6;`,
        },
        ['仅限已审核授权的教师、管理员或受托班委登录。请使用已绑定身份的「青柠点到」小程序扫码或确认登录码。']
      ),
      codeBox,
      statusText,
      refreshBtn,
    ]
  );

  function stopPolling() {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function startChallenge() {
    stopPolling();
    statusText.textContent = '正在获取登录码...';
    codeBox.innerHTML = '';

    try {
      const challenge = await api.startWebLogin();
      if (destroyed) return;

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
        if (destroyed) return;
        try {
          const res = await api.pollWebLogin({
            challengeId: challenge.challengeId,
            verifier: challenge.verifier,
          });
          if (res.status === 'confirmed' && res.sessionToken) {
            stopPolling();
            onSuccess(res.sessionToken);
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

  refreshBtn.addEventListener('click', () => {
    void startChallenge();
  });

  mountChildren(container, [card]);
  void startChallenge();

  return {
    destroy() {
      destroyed = true;
      stopPolling();
      card.remove();
    },
  };
}
