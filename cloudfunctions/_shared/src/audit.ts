export type AuditInput = {
  organizationId: string;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  at: string;
};

export function createAuditLog(input: AuditInput): AuditInput {
  return { ...input };
}
