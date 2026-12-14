export const QINGNING_UI_TOKENS = {
  colors: {
    primary: '#9EDB23',
    deepLeafGreen: '#175238',
    lightBackground: '#F7FAF3',
    textPrimary: '#175238',
    textSecondary: '#4A6356',
    border: '#DCE6D5',
    white: '#FFFFFF',
  },
  radius: {
    sm: 6,
    md: 12,
    lg: 18,
  },
  spacing: {
    xs: 4,
    sm: 8,
    md: 16,
    lg: 24,
  },
} as const;

export type QingningUiTokens = typeof QINGNING_UI_TOKENS;
