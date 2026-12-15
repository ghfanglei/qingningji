import { QINGNING_UI_TOKENS, type SessionProfile } from '@qingning/shared';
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

  const modalOverlayRoot = el('div', { 'data-region': 'force-pwd-modal' });

  const roleBadge = el(
    'span',
    {
      style: `font-size: 12px; padding: 2px 10px; border-radius: 999px; background: ${QINGNING_UI_TOKENS.colors.lightBackground}; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
    },
    ['统一工作台']
  );

  const changePwdBtn = el(
    'button',
    {
      type: 'button',
      'data-action': 'change-password',
      style: `padding: 7px 14px; border-radius: 6px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; background: #ffffff; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; cursor: pointer; font-size: 13px;`,
    },
    ['修改密码']
  );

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
    changePwdBtn,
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
          ['青柠集 v2.0']
        ),
        roleBadge,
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

  mountChildren(app, [header, mainContainer, footer, modalOverlayRoot]);

  const api = createCoreApiClient();
  let loginView: LoginViewHandle | null = null;
  let adminView: ReturnType<typeof mountOrgCourseView> | null = null;
  let currentProfile: SessionProfile | null = null;

  function roleLabel(role?: string): string {
    if (role === 'system_admin') return '系统管理员';
    if (role === 'teacher') return '授课教师';
    if (role === 'student') return '学生工作台';
    return '统一工作台';
  }

  function showChangePasswordModal(forced: boolean, onCompleted: (updated: SessionProfile) => void) {
    const oldPwdInput = el('input', {
      type: 'password',
      placeholder: forced ? '首次登录可留空或输入当前密码' : '请输入原密码',
      style: `width: 100%; padding: 9px 12px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; box-sizing: border-box;`,
    }) as HTMLInputElement;

    const newPwdInput = el('input', {
      type: 'password',
      placeholder: '请输入新密码（至少 6 位）',
      style: `width: 100%; padding: 9px 12px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; box-sizing: border-box;`,
    }) as HTMLInputElement;

    const confirmPwdInput = el('input', {
      type: 'password',
      placeholder: '请再次输入新密码',
      style: `width: 100%; padding: 9px 12px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; box-sizing: border-box;`,
    }) as HTMLInputElement;

    const errBox = el('div', { style: 'font-size: 12px; color: #b91c1c; min-height: 16px;' });

    const submitBtn = el(
      'button',
      {
        type: 'submit',
        style: `padding: 9px 16px; border: none; border-radius: 6px; background: ${QINGNING_UI_TOKENS.colors.deepLeafGreen}; color: #ffffff; font-weight: 600; cursor: pointer;`,
      },
      ['确认修改并继续']
    ) as HTMLButtonElement;

    const cancelBtn = forced
      ? null
      : el(
          'button',
          {
            type: 'button',
            style: `padding: 9px 14px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border}; border-radius: 6px; background: #ffffff; cursor: pointer;`,
          },
          ['取消']
        );

    const form = el('form', { style: 'display: grid; gap: 12px; margin-top: 14px;' }, [
      !forced
        ? el('label', { style: 'display: grid; gap: 4px; font-size: 13px;' }, [
            '原密码',
            oldPwdInput,
          ])
        : null,
      el('label', { style: 'display: grid; gap: 4px; font-size: 13px;' }, [
        '新密码',
        newPwdInput,
      ]),
      el('label', { style: 'display: grid; gap: 4px; font-size: 13px;' }, [
        '确认新密码',
        confirmPwdInput,
      ]),
      errBox,
      el('div', { style: 'display: flex; justify-content: flex-end; gap: 8px;' }, [
        cancelBtn,
        submitBtn,
      ]),
    ]);

    cancelBtn?.addEventListener('click', () => {
      mountChildren(modalOverlayRoot, []);
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPassword = newPwdInput.value;
      const confirm = confirmPwdInput.value;
      if (newPassword.length < 6) {
        errBox.textContent = '新密码长度至少为 6 位';
        return;
      }
      if (newPassword !== confirm) {
        errBox.textContent = '两次输入的新密码不一致';
        return;
      }

      errBox.textContent = '';
      submitBtn.disabled = true;
      try {
        const res = await api.changePassword({
          oldPassword: forced ? undefined : oldPwdInput.value,
          newPassword,
        });
        mountChildren(modalOverlayRoot, []);
        onCompleted(res.sessionProfile);
      } catch (err) {
        errBox.textContent = err instanceof Error ? err.message : '修改密码失败';
      } finally {
        submitBtn.disabled = false;
      }
    });

    const backdrop = el(
      'div',
      {
        style:
          'position: fixed; inset: 0; background: rgba(15, 35, 24, 0.5); display: flex; align-items: center; justify-content: center; padding: 20px; z-index: 1200;',
      },
      [
        el(
          'div',
          {
            style: `background: #ffffff; border-radius: 12px; max-width: 420px; width: 100%; padding: 22px; border: 1px solid ${QINGNING_UI_TOKENS.colors.border};`,
          },
          [
            el(
              'h3',
              {
                style: `margin: 0 0 6px; font-size: 18px; color: ${QINGNING_UI_TOKENS.colors.deepLeafGreen};`,
              },
              [forced ? '首次登录请修改初始密码' : '修改登录密码']
            ),
            el(
              'p',
              {
                style: `margin: 0; font-size: 13px; color: ${QINGNING_UI_TOKENS.colors.textSecondary};`,
              },
              [
                forced
                  ? '为保障账号安全，使用初始密码首次登录后须先修改密码方可进入工作台。'
                  : '修改成功后将立即生效。',
              ]
            ),
            form,
          ]
        ),
      ]
    );

    mountChildren(modalOverlayRoot, [backdrop]);
  }

  function enterWorkspace(profile: SessionProfile) {
    currentProfile = profile;
    roleBadge.textContent = roleLabel(profile.user.baseRole);
    headerActions.style.display = 'flex';
    mainContainer.innerHTML = '';
    adminView = mountOrgCourseView(mainContainer, api, {
      initialProfile: profile,
      onOpenChangePassword: () => {
        showChangePasswordModal(false, (updated) => {
          currentProfile = updated;
        });
      },
    });
    void adminView.refresh();
  }

  async function renderAuthState(knownProfile?: SessionProfile) {
    const token = localStorage.getItem(SESSION_KEY);
    loginView?.destroy();
    loginView = null;
    mountChildren(modalOverlayRoot, []);
    mainContainer.innerHTML = '';

    if (!token) {
      currentProfile = null;
      roleBadge.textContent = '统一登录';
      headerActions.style.display = 'none';
      adminView = null;
      loginView = mountLoginView(mainContainer, api, (newToken, sessionProfile) => {
        localStorage.setItem(SESSION_KEY, newToken);
        void renderAuthState(sessionProfile);
      });
      return;
    }

    try {
      const profile = knownProfile ?? (await api.getSessionProfile());
      if (profile.user.mustChangePassword) {
        headerActions.style.display = 'flex';
        roleBadge.textContent = roleLabel(profile.user.baseRole);
        showChangePasswordModal(true, (updated) => {
          enterWorkspace(updated);
        });
        return;
      }
      enterWorkspace(profile);
    } catch {
      localStorage.removeItem(SESSION_KEY);
      void renderAuthState();
    }
  }

  changePwdBtn.addEventListener('click', () => {
    if (!currentProfile) return;
    showChangePasswordModal(false, (updated) => {
      currentProfile = updated;
    });
  });

  reloadBtn.addEventListener('click', () => {
    void adminView?.refresh();
  });

  logoutBtn.addEventListener('click', () => {
    const token = localStorage.getItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    if (token) {
      void api.logoutWebLogin(token).catch(() => undefined);
    }
    void renderAuthState();
  });

  void renderAuthState();
}
