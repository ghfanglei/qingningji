import { renderMemberApp } from './MemberApp.js';
import { renderTaskApp } from './TaskApp.js';
import { renderCheckinApp } from './CheckinApp.js';
import { renderManagerApplicationsApp } from './ManagerApplicationsApp.js';
import { startWebApp } from './login.js';
import { renderAccountHome } from './AccountHome.js';
import { renderExportApp } from './ExportApp.js';
import { apiCommand } from './services/api.js';
import type { AccountIdentity } from './AccessApp.js';

const root = document.querySelector<HTMLDivElement>('#app')!;
const renderRoute = (target: HTMLDivElement) => {
  if (location.hash === '#/my') {
    target.innerHTML = '<main class="access-shell"><section class="access-content" role="status">正在读取我的任务…</section></main>';
    void apiCommand('auth/me', {}).then((identity) => {
      if (location.hash === '#/my') renderAccountHome(target, identity as AccountIdentity);
    }).catch((error) => {
      if (location.hash === '#/my') {
        target.innerHTML = '<main class="access-shell"><section class="access-content" role="alert"></section></main>';
        target.querySelector<HTMLElement>('[role="alert"]')!.textContent = error instanceof Error ? error.message : '任务暂时无法读取，请刷新重试。';
      }
    });
    return;
  }
  if (location.hash === '#/tasks') renderTaskApp(target);
  else if (location.hash === '#/checkin') renderCheckinApp(target);
  else if (location.hash === '#/export') renderExportApp(target);
  else if (location.hash === '#/applications') renderManagerApplicationsApp(target);
  else renderMemberApp(target);
};
window.addEventListener('hashchange', () => {
  if (sessionStorage.getItem('qingning-web-session')) renderRoute(root);
});
void startWebApp(root, renderRoute);
