export type WebContext = { hasWebAccess: boolean; role: 'super_admin' | 'admin' | 'member'; permissions: string[] };

const allNavigation = [
  { id: 'today', label: '今天', path: '/today' },
  { id: 'activities', label: '活动', path: '/activities', permission: 'attendance.manage' },
  { id: 'tasks', label: '任务', path: '/tasks', permission: 'task.manage' },
  { id: 'members', label: '成员与群组', path: '/members', permission: 'member.manage' },
  { id: 'venues', label: '场地与设备', path: '/venues', permission: 'venue.manage' },
  { id: 'data', label: '数据', path: '/data', permission: 'export.manage' },
  { id: 'settings', label: '组织与设置', path: '/settings', superOnly: true },
];

export function getNavigation(context: WebContext) {
  if (!context.hasWebAccess) return [];
  return allNavigation.filter((item) => !item.superOnly || context.role === 'super_admin').filter((item) => !item.permission || context.role === 'super_admin' || context.permissions.includes(item.permission));
}

export function resolveRoute(context: WebContext, path: string) {
  const item = allNavigation.find((candidate) => candidate.path === path);
  return item && getNavigation(context).some((candidate) => candidate.id === item.id) ? item.id : 'no-access';
}
