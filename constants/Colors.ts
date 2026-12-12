/**
 * Design tokens for Afterhours (dark street / neon-lime aesthetic).
 * Kept simple and centralized so all team members can reuse the same colors.
 */
export const AfterhoursTheme = {
  bg: '#0A0A0A',
  surface: '#141414',
  surfaceElevated: '#1C1C1E',
  border: '#262629',
  lime: '#D4FF00',
  limePressed: '#BBE200',
  textPrimary: '#FFFFFF',
  textSecondary: '#9CA3AF',
  textMuted: '#6B7280',
  textDark: '#0A0A0A',
  overlayDark: 'rgba(10, 10, 10, 0.72)',
} as const;

const tintColorLight = '#2f95dc';
const tintColorDark = AfterhoursTheme.lime;

/**
 * Default Expo template theme map (kept for compatibility with Themed.tsx).
 */
export default {
  light: {
    text: '#000',
    background: '#fff',
    tint: tintColorLight,
    tabIconDefault: '#ccc',
    tabIconSelected: tintColorLight,
  },
  dark: {
    text: AfterhoursTheme.textPrimary,
    background: AfterhoursTheme.bg,
    tint: tintColorDark,
    tabIconDefault: AfterhoursTheme.textMuted,
    tabIconSelected: AfterhoursTheme.lime,
  },
};
