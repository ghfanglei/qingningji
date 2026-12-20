export const QINGNING_UI_TOKENS = {
  colors: {
    canvas: '#F7FAF3',
    surface: '#FFFFFF',
    surfaceRaised: '#F1F6EC',
    border: '#DCE6D5',
    borderStrong: '#B8CCB0',
    primary: '#9EDB23',
    primaryHover: '#8ECC1B',
    primaryText: '#0F2E1F',
    deepLeafGreen: '#175238',
    deepLeafHover: '#1E6647',
    deepLeafTint: '#EEF7DF',
    textPrimary: '#14261C',
    textSecondary: '#4A6356',
    textMuted: '#7B9185',
    success: '#16A34A',
    warning: '#D97706',
    danger: '#DC2626',
    // 兼容旧版引用字段
    lightBackground: '#F7FAF3',
    white: '#FFFFFF',
  },
  radius: {
    sm: 6,
    md: 10,
    lg: 14,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
  },
} as const;

export type QingningUiTokens = typeof QINGNING_UI_TOKENS;
