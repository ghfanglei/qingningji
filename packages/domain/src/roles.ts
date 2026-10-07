export const ROLE = {
  SUPER_ADMIN: 'super_admin',
  ADMIN: 'admin',
  MEMBER: 'member',
} as const;

export type Role = (typeof ROLE)[keyof typeof ROLE];

const roleValues = new Set<string>(Object.values(ROLE));

export function isRole(value: string): value is Role {
  return roleValues.has(value);
}
