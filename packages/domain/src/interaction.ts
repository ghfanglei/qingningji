export const INTERACTION_STATUS = {
  PENDING_CONFIRMATION: 'pending_confirmation',
  CONFIRMED: 'confirmed',
  REVOKED: 'revoked',
} as const;

export type InteractionStatus =
  (typeof INTERACTION_STATUS)[keyof typeof INTERACTION_STATUS];

const allowedTransitions: Record<InteractionStatus, readonly InteractionStatus[]> = {
  [INTERACTION_STATUS.PENDING_CONFIRMATION]: [
    INTERACTION_STATUS.CONFIRMED,
    INTERACTION_STATUS.REVOKED,
  ],
  [INTERACTION_STATUS.CONFIRMED]: [INTERACTION_STATUS.REVOKED],
  [INTERACTION_STATUS.REVOKED]: [],
};

export function canTransitionInteraction(
  from: InteractionStatus,
  to: InteractionStatus,
): boolean {
  return allowedTransitions[from].includes(to);
}
