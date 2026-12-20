import type { PermissionScopeType } from '@qingning/shared';

export const ICP_FOOTER_TEXT =
  '© 2026 青柠集 · 长沙飞来石信息科技有限责任公司 / 湘ICP备2025149219号-2';

export function formatRoleLabel(role?: string): string {
  if (role === 'system_admin') return '管理员';
  if (role === 'teacher') return '教师';
  if (role === 'student') return '学生';
  return '成员';
}

export function formatUserStatusLabel(status?: string): string {
  if (status === 'active') return '正常';
  if (status === 'disabled') return '已禁用';
  return '未知';
}

export function formatScopeTypeLabel(scopeType?: PermissionScopeType | string): string {
  if (scopeType === 'platform') return '全平台';
  if (scopeType === 'course') return '课程';
  if (scopeType === 'organization') return '班级与组织';
  return '范围';
}

export function formatDeviceStatusLabel(status?: string): string {
  if (status === 'approved') return '信号正常';
  if (status === 'pending') return '待审核';
  if (status === 'rejected') return '已驳回';
  if (status === 'disabled') return '已停用';
  return '未知';
}

export function formatLeaveStatusLabel(status?: string): string {
  if (status === 'pending') return '待审批';
  if (status === 'approved') return '已批准';
  if (status === 'rejected') return '已驳回';
  return '未知';
}

export function formatTaskStatusLabel(
  status?: string,
  preserveOnTimeOnResubmit?: boolean
): string {
  if (status === 'graded') return '已发布';
  if (status === 'submitted') return '待批改';
  if (status === 'returned') {
    return preserveOnTimeOnResubmit ? '需修改（不扣迟交分）' : '需修改';
  }
  return '未提交';
}

export function formatAuditActionLabel(action: string): string {
  const map: Record<string, string> = {
    'admin.users.create': '新建账号',
    'admin.users.updateStatus': '更新账号状态',
    'admin.resetPassword': '重置密码',
    'auth.bindWechat': '绑定微信',
    'auth.unbindWechat': '解绑微信',
    'auth.changePassword': '修改密码',
    'auth.web.confirm': '扫码登录确认',
    'auth.bootstrap_admin': '初始化管理员',
    'core.permission.grant': '分配权限',
    'core.permission.revoke': '回收权限',
  };
  return map[action] ?? action;
}
