import './styles/qingning-theme.css';
import type { SessionProfile } from '@qingning/shared';
import { createCoreApiClient } from './core/api';
import { el, mountChildren } from './core/dom';
import { mountLoginView, type LoginViewHandle } from './views/LoginView';
import { mountOrgCourseView } from './views/OrgCourseView';

const SESSION_KEY = 'qingning_session_token';
const app = document.querySelector<HTMLElement>('#app');

if (app) {
  const pageRoot = el('div', { 'data-region': 'page-root' });
  const modalOverlayRoot = el('div', { 'data-region': 'force-pwd-modal' });
  mountChildren(app, [pageRoot, modalOverlayRoot]);

  const api = createCoreApiClient();
  let loginView: LoginViewHandle | null = null;
  let workspaceView: ReturnType<typeof mountOrgCourseView> | null = null;

  function showChangePasswordModal(
    forced: boolean,
    onCompleted: (updated: SessionProfile) => void
  ) {
    const oldPwdInput = el('input', {
      type: 'password',
      className: 'qn-input',
      placeholder: forced ? '可留空或输入当前密码' : '请输入原密码',
    }) as HTMLInputElement;

    const newPwdInput = el('input', {
      type: 'password',
      className: 'qn-input',
      placeholder: '至少 6 位新密码',
    }) as HTMLInputElement;

    const confirmPwdInput = el('input', {
      type: 'password',
      className: 'qn-input',
      placeholder: '再次输入新密码',
    }) as HTMLInputElement;

    const errBox = el('div', { className: 'qn-text-danger' });

    const submitBtn = el(
      'button',
      { type: 'submit', className: 'qn-btn-primary' },
      ['修改密码']
    ) as HTMLButtonElement;

    const cancelBtn = forced
      ? null
      : el('button', { type: 'button', className: 'qn-btn-ghost' }, ['取消']);

    const form = el('form', { className: 'qn-stack qn-mt-md' }, [
      !forced ? el('label', { className: 'qn-field' }, ['原密码', oldPwdInput]) : null,
      el('label', { className: 'qn-field' }, ['新密码', newPwdInput]),
      el('label', { className: 'qn-field' }, ['确认密码', confirmPwdInput]),
      errBox,
      el('div', { className: 'qn-row-end' }, [cancelBtn, submitBtn]),
    ]);

    cancelBtn?.addEventListener('click', () => mountChildren(modalOverlayRoot, []));

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const newPassword = newPwdInput.value;
      if (newPassword.length < 6) {
        errBox.textContent = '新密码至少 6 位';
        return;
      }
      if (newPassword !== confirmPwdInput.value) {
        errBox.textContent = '两次输入的密码不一致';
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

    mountChildren(modalOverlayRoot, [
      el('div', { className: 'qn-modal-backdrop' }, [
        el('div', { className: 'qn-modal qn-modal-sm' }, [
          el('h3', { className: 'qn-title qn-mb-sm' }, [
            forced ? '首次登录修改密码' : '修改密码',
          ]),
          el('p', { className: 'qn-secondary' }, [
            forced ? '请先修改初始密码后再进入系统' : '修改后立即生效',
          ]),
          form,
        ]),
      ]),
    ]);
  }

  function logout() {
    const token = localStorage.getItem(SESSION_KEY);
    localStorage.removeItem(SESSION_KEY);
    if (token) {
      void api.logoutWebLogin(token).catch(() => undefined);
    }
    void renderAuthState();
  }

  function enterWorkspace(profile: SessionProfile) {
    workspaceView?.destroy();
    workspaceView = mountOrgCourseView(pageRoot, api, {
      initialProfile: profile,
      onOpenChangePassword: () => {
        showChangePasswordModal(false, () => undefined);
      },
      onLogout: logout,
    });
    void workspaceView.refresh();
  }

  async function renderAuthState(knownProfile?: SessionProfile) {
    const token = localStorage.getItem(SESSION_KEY);
    loginView?.destroy();
    loginView = null;
    workspaceView?.destroy();
    workspaceView = null;
    mountChildren(modalOverlayRoot, []);
    mountChildren(pageRoot, []);

    if (!token) {
      loginView = mountLoginView(pageRoot, api, (newToken, sessionProfile) => {
        localStorage.setItem(SESSION_KEY, newToken);
        void renderAuthState(sessionProfile);
      });
      return;
    }

    try {
      const profile = knownProfile ?? (await api.getSessionProfile());
      if (profile.user.mustChangePassword) {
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

  void renderAuthState();
}
