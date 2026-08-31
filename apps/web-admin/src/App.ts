import { getNavigation, resolveRoute, type WebContext } from './routes.js';

type WebSession = WebContext & { displayName: string; organizationName: string };

const previewSession: WebSession = {
  hasWebAccess: true,
  role: 'super_admin',
  permissions: [],
  displayName: '方磊',
  organizationName: '青柠集',
};

const moduleCopy: Record<string, { eyebrow: string; title: string; description: string; action?: string }> = {
  today: { eyebrow: '统一管理中心', title: '把现场的事，办得清楚一点。', description: '活动、任务和待处理事项会集中显示在这里。', action: '新建活动' },
  activities: { eyebrow: '活动管理', title: '活动管理', description: '创建活动、设置参与范围，并查看每次活动的签到名单。', action: '新建活动' },
  tasks: { eyebrow: '任务管理', title: '任务管理', description: '发布活动任务或独立任务，查看提交并记录评分。', action: '新建任务' },
  members: { eyebrow: '成员名册', title: '成员名册', description: '通过 Excel 导入成员和群组，并处理资料修改申请。', action: '导入名册' },
  data: { eyebrow: '数据导出', title: '数据导出', description: '按当前管理员范围导出成员、活动签到、任务和评分。' },
  venues: { eyebrow: '设备', title: '设备', description: '查看已授权设备；超级管理员可以录入和调整设备授权。' },
  extensions: { eyebrow: '功能中心', title: '功能中心', description: '后续功能保持独立扩展，不影响当前数据。' },
  settings: { eyebrow: '权限与设置', title: '权限与设置', description: '审核普通管理员申请，并查看授权范围。' },
};

function sessionFromStorage(): WebSession {
  try {
    const value = JSON.parse(sessionStorage.getItem('qingning-web-session') || 'null') as Partial<WebSession> | null;
    if (value?.hasWebAccess && (value.role === 'super_admin' || value.role === 'admin' || value.role === 'member')) {
      return {
        hasWebAccess: true,
        role: value.role,
        permissions: Array.isArray(value.permissions) ? value.permissions.filter((item): item is string => typeof item === 'string') : [],
        displayName: typeof value.displayName === 'string' ? value.displayName : '当前用户',
        organizationName: typeof value.organizationName === 'string' ? value.organizationName : '青柠集',
      };
    }
  } catch { /* 无效本地会话回退到本地预览身份。 */ }
  return previewSession;
}

function currentPath() {
  const path = location.hash.replace(/^#/, '');
  return path.startsWith('/') ? path : '/today';
}

export function renderApp(root: HTMLDivElement) {
  const session = sessionFromStorage();
  let sideOpen = false;

  const render = () => {
    const navigation = getNavigation(session);
    const activeId = resolveRoute(session, currentPath());
    const active = moduleCopy[activeId] ?? { eyebrow: '青柠集', title: '无法打开此页面', description: '当前账号没有此功能的使用权限。' };
    root.innerHTML = `<main class="shell ${sideOpen ? 'side-open' : ''}">
      <aside class="side" id="side">
        <div class="brand"><img src="./assets/logo-qingningji-v1.png" alt="青柠集"/><strong>青柠集</strong></div>
        <p class="product">统一管理中心</p>
        <nav aria-label="主要功能">${navigation.map((item) => `<a href="#${item.path}" class="${item.id === activeId ? 'active' : ''}">${item.label}</a>`).join('')}</nav>
        <section class="account"><span class="avatar">${session.displayName.slice(0, 1)}</span><span><b>${session.displayName}</b><small>${session.role === 'super_admin' ? '超级管理员' : session.role === 'admin' ? '管理员' : '成员'}</small></span><button type="button" id="logout" title="退出当前账号并返回登录页">退出登录</button></section>
        <p class="legal">© 2026 青柠集</p>
      </aside>
      <section class="workspace">
        <header class="mobile-bar"><button type="button" id="menu" aria-label="打开功能菜单">菜单</button><span>${session.organizationName}</span></header>
        <header class="page-head"><div><span class="eyebrow">${active.eyebrow}</span><h1>${active.title}</h1><p>${active.description}</p></div>${active.action ? `<button type="button" class="primary" data-primary-action>${active.action}</button>` : ''}</header>
        <section class="module-stage" id="module-stage" data-module="${activeId}" aria-live="polite"><div class="empty-state"><i>🍋</i><strong>正在接入真实数据</strong><p>页面外壳已经就绪，本模块的数据与操作会在当前 Web 完成阶段接入。</p></div></section>
      </section>
      <button type="button" class="scrim" id="scrim" aria-label="关闭功能菜单"></button>
    </main>`;
    root.querySelector<HTMLButtonElement>('#menu')?.addEventListener('click', () => { sideOpen = true; render(); });
    root.querySelector<HTMLButtonElement>('#scrim')?.addEventListener('click', () => { sideOpen = false; render(); });
    root.querySelectorAll<HTMLAnchorElement>('nav a').forEach((link) => link.addEventListener('click', () => { sideOpen = false; }));
    root.querySelector<HTMLButtonElement>('#logout')?.addEventListener('click', () => {
      sessionStorage.removeItem('qingning-web-session');
      location.href = './login-preview.html';
    });
  };

  window.addEventListener('hashchange', render);
  render();
}
