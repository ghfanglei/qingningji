export const QINGNING_COLORS = {
  primary: '#9EDB23',
  primaryDeep: '#5B9410',
  ink: '#175238',
  muted: '#6A7E70',
  background: '#F7FAF3',
  surface: '#FFFFFF',
  info: '#DDF2EE',
  warning: '#F2B84B',
  danger: '#E56C59',
} as const;

export const QINGNING_TOKENS = {
  radius: {
    card: 16,
    control: 12,
    pill: 999,
  },
  spacing: {
    compact: 8,
    normal: 16,
    section: 24,
  },
  fontWeight: {
    regular: 400,
    medium: 500,
    strong: 600,
  },
} as const;

export const ATTENDANCE_STATUS_LABEL = {
  pending: '待签到',
  checked_in: '已签到',
  late_pending_review: '补签待审核',
  late: '迟到',
  leave_pending_review: '请假待审核',
  approved_leave: '已请假',
  rejected: '未通过',
  absent: '缺席',
  revoked: '已撤销',
} as const;
