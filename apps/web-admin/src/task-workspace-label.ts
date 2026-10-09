type Workspace = { organizationName: string; managerName?: string; groups: string[] };

export function taskWorkspaceLabels(workspaces: Workspace[]): string[] {
  const labels = workspaces.map((item, index) => [
    item.organizationName,
    item.managerName?.trim() || `管理空间 ${index + 1}`,
    item.groups.filter(Boolean).join('、'),
  ].filter(Boolean).join(' / '));
  return labels.map((label, index) => labels.indexOf(label) !== labels.lastIndexOf(label) ? `${label}（${index + 1}）` : label);
}
