import type { BaseRole, PermissionScopeType, UserStatus } from '@qingning/shared';
import { PERMISSION_PRESETS } from '../../components/PermissionModal';
import type { CoreApiClient } from '../../core/api';
import type { Store } from '../../core/store';
import type { WorkspaceState } from './workspaceState';

export interface HandlerContext {
  api: CoreApiClient;
  store: Store<WorkspaceState>;
  refreshAll: () => Promise<void>;
  notify: (message: string) => void;
  setError: (err: unknown, fallback: string) => void;
}

export function computeExpiryTimestamp(option: string): number | null {
  const now = Date.now();
  if (option === '30d') return now + 30 * 24 * 3600_000;
  if (option === 'semester') return now + 120 * 24 * 3600_000;
  return null;
}

export async function handleAdminClick(
  ctx: HandlerContext,
  action: string,
  target: HTMLElement
): Promise<boolean> {
  const { api, store, refreshAll, notify, setError } = ctx;

  if (action === 'toggle-admin-create') {
    store.setState((prev) => ({ showAdminCreateForm: !prev.showAdminCreateForm }));
    return true;
  }

  if (action === 'admin-filter-role') {
    const val = (target.dataset.roleVal ?? 'all') as 'all' | BaseRole;
    store.setState({ adminRoleFilter: val });
    return true;
  }

  if (action === 'admin-reset-password') {
    const targetUserId = target.dataset.userId ?? '';
    if (!targetUserId) return true;
    const customPwd = window.prompt('输入新密码（留空则重置为账号后 6 位）', '');
    if (customPwd === null) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.adminResetPassword({
        targetUserId,
        newPassword: customPwd.trim() || undefined,
      });
      await refreshAll();
      notify('密码已重置');
    } catch (err) {
      setError(err, '重置密码失败');
    }
    return true;
  }

  if (action === 'admin-toggle-status') {
    const targetUserId = target.dataset.userId ?? '';
    const nextStatus = (target.dataset.nextStatus ?? 'disabled') as UserStatus;
    if (!targetUserId) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.adminUpdateUserStatus({ targetUserId, status: nextStatus });
      await refreshAll();
      notify(nextStatus === 'disabled' ? '账号已禁用' : '账号已启用');
    } catch (err) {
      setError(err, '更新账号状态失败');
    }
    return true;
  }

  if (action === 'admin-unbind-wechat') {
    const targetUserId = target.dataset.userId ?? '';
    if (!targetUserId) return true;
    if (!window.confirm('确认解绑该账号的微信吗？')) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.unbindWechat({ targetUserId, reason: '管理员解绑微信' });
      await refreshAll();
      notify('已解绑微信');
    } catch (err) {
      setError(err, '解绑微信失败');
    }
    return true;
  }

  if (action === 'open-perm-modal') {
    const scopeType = (target.dataset.scopeType ?? 'organization') as PermissionScopeType;
    const scopeId = target.dataset.scopeId ?? '';
    const scopeName = target.dataset.scopeName ?? '';
    try {
      store.setState({ loading: true, errorMessage: null });
      const members = await api.listScopeMembers({ scopeType, scopeId });
      store.setState({
        loading: false,
        permModal: {
          scopeType,
          scopeId,
          scopeName,
          members,
          selectedMemberId: members[0]?.userId ?? null,
          selectedPresetKey: null,
          selectedPermissions: [],
          expiresOption: 'semester',
        },
      });
    } catch (err) {
      setError(err, '加载成员列表失败');
    }
    return true;
  }

  if (action === 'close-perm-modal') {
    store.setState({ permModal: null });
    return true;
  }

  if (action === 'select-perm-member') {
    const pm = store.getState().permModal;
    if (pm) {
      store.setState({ permModal: { ...pm, selectedMemberId: target.dataset.userId ?? null } });
    }
    return true;
  }

  if (action === 'apply-perm-preset') {
    const pm = store.getState().permModal;
    const presetKey = target.dataset.preset ?? '';
    const preset = PERMISSION_PRESETS[presetKey];
    if (pm && preset) {
      store.setState({
        permModal: {
          ...pm,
          selectedPresetKey: presetKey,
          selectedPermissions: [...preset.permissions],
        },
      });
    }
    return true;
  }

  if (action === 'submit-perm-grant') {
    const pm = store.getState().permModal;
    const userId = target.dataset.userId ?? '';
    if (!pm || !userId || pm.selectedPermissions.length === 0) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.grantMemberPermissions({
        userId,
        scopeType: pm.scopeType,
        scopeId: pm.scopeId,
        permissions: pm.selectedPermissions,
        presetKey: pm.selectedPresetKey ?? undefined,
        expiresAt: computeExpiryTimestamp(pm.expiresOption),
      });
      const members = await api.listScopeMembers({
        scopeType: pm.scopeType,
        scopeId: pm.scopeId,
      });
      store.setState({
        loading: false,
        permModal: { ...pm, members },
      });
      notify('权限已分配');
    } catch (err) {
      setError(err, '分配权限失败');
    }
    return true;
  }

  if (action === 'revoke-perm-grant') {
    const pm = store.getState().permModal;
    const grantId = target.dataset.grantId ?? '';
    if (!pm || !grantId) return true;
    try {
      store.setState({ loading: true, errorMessage: null });
      await api.revokePermissionGrant({ grantId });
      const members = await api.listScopeMembers({
        scopeType: pm.scopeType,
        scopeId: pm.scopeId,
      });
      store.setState({ loading: false, permModal: { ...pm, members } });
      notify('权限已回收');
    } catch (err) {
      setError(err, '回收权限失败');
    }
    return true;
  }

  return false;
}

export async function handleAdminSubmit(
  ctx: HandlerContext,
  formName: string,
  form: HTMLFormElement
): Promise<boolean> {
  if (formName !== 'admin-create-user') return false;
  const { api, store, refreshAll, notify, setError } = ctx;
  const fd = new FormData(form);
  const accountNo = String(fd.get('accountNo') ?? '').trim();
  const name = String(fd.get('name') ?? '').trim();
  const baseRole = String(fd.get('baseRole') ?? 'teacher') as BaseRole;
  const initialPassword = String(fd.get('initialPassword') ?? '').trim();

  try {
    store.setState({ loading: true, errorMessage: null });
    await api.adminCreateUser({
      accountNo,
      name,
      baseRole,
      ...(initialPassword ? { initialPassword } : {}),
    });
    form.reset();
    store.setState({ showAdminCreateForm: false });
    await refreshAll();
    notify('账号已创建');
  } catch (err) {
    setError(err, '创建账号失败');
  }
  return true;
}
