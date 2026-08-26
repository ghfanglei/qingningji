import { getNavigation, type WebContext } from './routes';

const context: WebContext = { hasWebAccess: true, role: 'super_admin', permissions: [] };

export function renderApp(root: HTMLDivElement) {
  const nav = getNavigation(context).map((item) => `<a href="#${item.path}">${item.label}</a>`).join('');
  root.innerHTML = `<main class="shell"><aside><div class="brand-lockup"><img src="/assets/logo-checkin.png" alt="青柠点到"/><div class="mark">青柠点到</div></div><div class="org">青柠开发组织⌄</div><nav>${nav}</nav><div class="account">管理员<br><small>超级管理员</small></div></aside><section class="content"><header><div><span class="eyebrow">今天</span><h1>把现场的事，办得清楚一点。</h1></div><button>新建计划</button></header><div class="notice">当前为开发数据。真实成员、证明材料与设备信息不会出现在这里。</div><div class="grid"><article><span>进行中</span><strong>暂无进行中的活动</strong><p>活动开始后，这里会显示现场签到与点名入口。</p></article><article><span>待处理</span><strong>0 项审核</strong><p>补签、请假、资料修改和协作记录会集中在这里。</p></article></div></section></main>`;
}
