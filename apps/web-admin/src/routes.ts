export type WebContext = { hasWebAccess: boolean; role: 'super_admin' | 'admin' | 'member'; permissions: string[] };
export type NavigationModule = { id: string; label: string; path: string; permission?: string; superOnly?: boolean };

export const defaultNavigation: NavigationModule[] = [
  { id: 'today', label: '工作台', path: '/today' },
  { id: 'activities', label: '活动管理', path: '/activities', permission: 'attendance.manage' },
  { id: 'tasks', label: '任务管理', path: '/tasks', permission: 'task.manage' },
  { id: 'members', label: '成员名册', path: '/members', permission: 'member.manage' },
  { id: 'data', label: '数据导出', path: '/data', permission: 'export.manage' },
  { id: 'venues', label: '设备', path: '/venues', permission: 'venue.manage' },
  { id: 'extensions', label: '功能中心', path: '/extensions', permission: 'extension.manage' },
  { id: 'settings', label: '权限与设置', path: '/settings', superOnly: true },
];

export function getNavigation(context: WebContext, modules: NavigationModule[] = defaultNavigation) {
  if (!context.hasWebAccess) return [];
  return modules.filter((item) => !item.superOnly || context.role === 'super_admin').filter((item) => !item.permission || context.role === 'super_admin' || context.permissions.includes(item.permission));
}

export function resolveRoute(context: WebContext, path: string, modules: NavigationModule[] = defaultNavigation) {
  const item = modules.find((candidate) => candidate.path === path);
  return item && getNavigation(context, modules).some((candidate) => candidate.id === item.id) ? item.id : 'no-access';
}
