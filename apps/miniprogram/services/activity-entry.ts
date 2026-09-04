export type ActivityEntryMode = 'roster' | 'self_registration' | 'guest';

export type ActivityLocator = {
  organizationId: string;
  activityId: string;
};

export type ActivityEntryFields = {
  name: string;
  unit: string;
  memberNo: string;
};

type EntryField = {
  name: keyof ActivityEntryFields;
  label: string;
  placeholder: string;
};

type EntryPresentation = {
  title: string;
  description: string;
  buttonText: string;
  fields: EntryField[];
};

function trimmedString(value: unknown) {
  return typeof value === 'string' ? value.trim() : '';
}

function sceneOptions(scene: unknown) {
  const value = trimmedString(scene);
  if (!value) return {};
  try {
    return Object.fromEntries(new URLSearchParams(decodeURIComponent(value)));
  } catch {
    return {};
  }
}

function pathOptions(path: unknown) {
  const value = trimmedString(path);
  const query = value.includes('?') ? value.slice(value.indexOf('?') + 1) : '';
  if (!query) return {};
  try {
    return Object.fromEntries(new URLSearchParams(query));
  } catch {
    return {};
  }
}

export function resolveActivityLocator(options: Record<string, unknown>): ActivityLocator | undefined {
  const scene = sceneOptions(options.scene);
  const path = pathOptions(options.path);
  const organizationId = trimmedString(options.organizationId) || trimmedString(scene.organizationId) || trimmedString(path.organizationId);
  const activityId = trimmedString(options.activityId) || trimmedString(scene.activityId) || trimmedString(path.activityId);
  return organizationId && activityId ? { organizationId, activityId } : undefined;
}

export function isActivityScanCancelled(error: unknown) {
  const message = error instanceof Error
    ? error.message
    : trimmedString((error as { errMsg?: unknown } | null)?.errMsg) || trimmedString(error);
  return /cancel/i.test(message);
}

const nameField: EntryField = { name: 'name', label: '姓名', placeholder: '请输入真实姓名' };
const unitField: EntryField = { name: 'unit', label: '单位', placeholder: '例如学校、公司或社团' };
const memberNoField: EntryField = { name: 'memberNo', label: '工号 / 学号', placeholder: '请输入工号或学号' };

const presentations: Record<ActivityEntryMode, EntryPresentation> = {
  roster: {
    title: '验证成员身份',
    description: '请填写与成员名册一致的信息，验证后完成本次签到。',
    buttonText: '验证并签到',
    fields: [nameField, memberNoField],
  },
  self_registration: {
    title: '登记身份并签到',
    description: '首次参加请登记身份；下次可直接使用已绑定的成员信息。',
    buttonText: '登记并签到',
    fields: [nameField, unitField, memberNoField],
  },
  guest: {
    title: '填写信息并签到',
    description: '信息只用于本次签到记录，不会加入组织成员名册。',
    buttonText: '确认签到',
    fields: [nameField, unitField],
  },
};

export function entryPresentationFor(mode: ActivityEntryMode): EntryPresentation {
  return presentations[mode];
}

export function validateEntryFields(mode: ActivityEntryMode, fields: ActivityEntryFields) {
  if (!fields.name.trim()) return '请填写姓名。';
  if ((mode === 'self_registration' || mode === 'guest') && !fields.unit.trim()) return '请填写单位。';
  if ((mode === 'roster' || mode === 'self_registration') && !fields.memberNo.trim()) return '请填写工号或学号。';
  return undefined;
}
