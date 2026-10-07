export type Brand<Value, Name extends string> = Value & {
  readonly __brand: Name;
};

export type OrganizationId = Brand<string, 'OrganizationId'>;
export type UserId = Brand<string, 'UserId'>;
export type MemberId = Brand<string, 'MemberId'>;
export type GroupId = Brand<string, 'GroupId'>;
export type ActivityId = Brand<string, 'ActivityId'>;
export type TaskId = Brand<string, 'TaskId'>;

export interface EffectivePeriod {
  effectiveFrom: string;
  effectiveTo?: string;
}
