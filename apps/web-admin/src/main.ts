import { QINGNING_UI_TOKENS } from '@qingning/shared';
import { createCoreApiClient } from './core/api';
import { el, mountChildren } from './core/dom';
import { mountLoginView, type LoginViewHandle } from './views/LoginView';
import { mountOrgCourseView } from './views/OrgCourseView';

const SESSION_KEY = 'qingning_session_token';
const app = document.querySelector<HTMLElement>('#app');

if (app) {
  app.style.minHeight = '100vh';
  app.style.display = 'flex';
  app.style.flexDirection = 'column';
  app.style.backgroundColor = QINGNING_UI_TOKENS.colors.lightBackground;
  app.style.color = QINGNING_UI_TOKENS.colors.textPrimary;
  app.style.fontFamily = "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif";

  const mainContainer = el('main', {
    style:
      'flex: 1; padding: 28px 32px; max-width: 1080px; width: 100%; margin: 0 auto; box-sizing: border-box;',
  });

  const reloadBtn = el(
    'button',
    {
      type: 'button',
      'data-action': 'reload-all',
      style: `padding: 7px 14px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; cursor: pointer; font-size: 13px;`,
    },
    ['刷新数据']
  );

  const logoutBtn = el(
    'button',
    {
      type: 'button',
      'data-action': 'logout',
      style: `padding: 7px 14px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; color: #8c2f2f; cursor: pointer; font-size: 13px;`,
    },
    ['退出登录']
  );

  const headerActions = el('div', { style: 'display: flex; gap: 8px; align-items: center;' }, [
    reloadBtn,
    logoutBtn,
  ]);

  const header = el(
    'header',
    {
      style: `background: #ffffff; border-bottom: 1px solid ${QINGNING_UI_TOKENS.colors.border}; padding: 16px 32px; display: flex; justify-content: space-between; align-items: center;`,
    },
    [
      el('div', { style: 'display: flex; align-items: center; gap: 12px;' }, [
        el(
          'h1',
          {
            style: `margin: 0; font-size: 20px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
          },
          ['青柠集 v2.0 管理后台']
        ),
        el(
          'span',
          {
            style: `font-size: 12px; padding: 2px 10px; border-radius: 999px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
          },
          ['组织与课程管理']
        ),
      ]),
      headerActions,
    ]
  );

  const footer = el(
    'footer',
    {
      style: `padding: 16px 32px; font-size: 12px; color: ${QINGNING_UI_TOKENS.colors.textSecondary}; border-top: 1px solid ${QINGNING_UI_TOKENS.colors.border};`,
    },
    ['© 2026 青柠集 · 长沙飞来石信息科技有限责任公司 / 湘ICP备2025149219号-2']
  );

  mountChildren(app, [header, mainContainer, footer]);

  const api = createCoreApiClient();
  let loginView: LoginViewHandle | null = null;
  let adminView: ReturnType<typeof mountOrgCourseView> | null = null;

  function renderAuthState() {
    const token = localStorage.getItem(SESSION_KEY);
    loginView?.destroy();
    loginView = null;
    mainContainer.innerHTML = '';

    if (!token) {
      headerActions.style.display = 'none';
      adminView = null;
      loginView = mountLoginView(mainContainer, api, (newToken) => {
        localStorage.setItem(SESSION_KEY, newToken);
        renderAuthState();
      });
      return;
    }

    headerActions.style.display = 'flex';
    adminView = mountOrgCourseView(mainContainer, api);
    void adminView.refresh();
  }

  reloadBtn.addEventListener('click', () => {
    void adminView?.refresh();
  });

  logoutBtn.addEventListener('click', () => {
    const token = localStorage.getItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    if (token) {
      void api.logoutWebLogin(token).catch(() => undefined);
    }
    renderAuthState();
  });

  renderAuthState();
}
