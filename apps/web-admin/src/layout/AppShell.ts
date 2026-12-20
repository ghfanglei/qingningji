import type { SessionProfile } from '@qingning/shared';
import { formatRoleLabel, ICP_FOOTER_TEXT } from '../core/copy';
import { el, mountChildren } from '../core/dom';

export interface NavItem {
  id: string;
  label: string;
}

export interface AppShellHandle {
  workspaceEl: HTMLElement;
  setActiveNav: (id: string, title: string) => void;
  setNavItems: (items: NavItem[], activeId: string) => void;
  updateProfile: (profile: SessionProfile) => void;
  destroy: () => void;
}

export interface AppShellOptions {
  profile: SessionProfile;
  navItems: NavItem[];
  activeNavId: string;
  onSelectNav: (id: string) => void;
  onReload: () => void;
  onChangePassword: () => void;
  onLogout: () => void;
}

/**
 * 浅色极简应用壳层：
 * 桌面端左侧固定纯白窄侧栏 228px + 顶部紧凑标题与账号操作条 + 右侧全宽浅色工作区；
 * 窄屏自动折叠为顶部横向导航。
 */
export function mountAppShell(
  container: HTMLElement,
  options: AppShellOptions
): AppShellHandle {
  let currentNavItems = options.navItems;
  let currentActiveId = options.activeNavId;

  const navContainer = el('nav', { className: 'qn-nav', 'aria-label': '主导航' });
  const userSummary = el('div', { className: 'qn-sidebar-footer' });
  const pageTitleEl = el('h1', { className: 'qn-title' }, ['青柠集']);
  const roleBadgeEl = el('span', { className: 'qn-badge' }, [
    formatRoleLabel(options.profile.user.baseRole),
  ]);
  const workspaceEl = el('main', { className: 'qn-workspace' });

  const reloadBtn = el(
    'button',
    { type: 'button', className: 'qn-btn-ghost qn-btn-sm' },
    ['刷新']
  );
  const pwdBtn = el(
    'button',
    { type: 'button', className: 'qn-btn-ghost qn-btn-sm' },
    ['修改密码']
  );
  const logoutBtn = el(
    'button',
    { type: 'button', className: 'qn-btn-danger qn-btn-sm' },
    ['退出']
  );

  const sidebar = el('aside', { className: 'qn-sidebar' }, [
    el('div', { className: 'qn-brand' }, [
      el('span', { className: 'qn-brand-mark' }),
      el('span', { className: 'qn-brand-name' }, ['青柠集']),
    ]),
    navContainer,
    userSummary,
  ]);

  const topbar = el('header', { className: 'qn-topbar' }, [
    el('div', { className: 'qn-topbar-left' }, [pageTitleEl, roleBadgeEl]),
    el('div', { className: 'qn-topbar-actions' }, [reloadBtn, pwdBtn, logoutBtn]),
  ]);

  const footer = el('footer', { className: 'qn-footer' }, [ICP_FOOTER_TEXT]);

  const shell = el('div', { className: 'qn-shell' }, [
    sidebar,
    el('div', { className: 'qn-shell-body' }, [topbar, workspaceEl, footer]),
  ]);

  function renderProfileFooter(profile: SessionProfile) {
    const account = profile.user.accountNo ?? profile.user.studentNo ?? '';
    roleBadgeEl.textContent = formatRoleLabel(profile.user.baseRole);
    mountChildren(userSummary, [
      el('div', { className: 'qn-strong' }, [profile.user.name || account || '当前账号']),
      account ? el('div', { className: 'qn-num' }, [`账号 ${account}`]) : null,
    ]);
  }

  function renderNav() {
    mountChildren(
      navContainer,
      currentNavItems.map((item) => {
        const btn = el(
          'button',
          {
            type: 'button',
            className: `qn-nav-item${item.id === currentActiveId ? ' is-active' : ''}`,
            'data-nav-id': item.id,
          },
          [item.label]
        );
        btn.addEventListener('click', () => options.onSelectNav(item.id));
        return btn;
      })
    );
  }

  reloadBtn.addEventListener('click', options.onReload);
  pwdBtn.addEventListener('click', options.onChangePassword);
  logoutBtn.addEventListener('click', options.onLogout);

  renderProfileFooter(options.profile);
  renderNav();
  const initialItem = currentNavItems.find((i) => i.id === currentActiveId);
  if (initialItem) {
    pageTitleEl.textContent = initialItem.label;
  }

  mountChildren(container, [shell]);

  return {
    workspaceEl,
    setActiveNav(id, title) {
      currentActiveId = id;
      pageTitleEl.textContent = title;
      renderNav();
    },
    setNavItems(items, activeId) {
      currentNavItems = items;
      currentActiveId = activeId;
      const found = items.find((i) => i.id === activeId);
      if (found) pageTitleEl.textContent = found.label;
      renderNav();
    },
    updateProfile(profile) {
      renderProfileFooter(profile);
    },
    destroy() {
      shell.remove();
    },
  };
}
