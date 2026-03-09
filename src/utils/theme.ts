import { Platform } from 'react-native';

/* ── Color type ──────────────────────────────────────── */
export type ThemeColors = {
  bg: string;
  card: string;
  cardLight: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  protein: string;
  carbs: string;
  fat: string;
  separator: string;
  ringTrack: string;
  success: string;
  danger: string;
};

/* ── Dark palette (Coinbase-inspired) ────────────────── */
export const darkColors: ThemeColors = {
  bg: '#0A0B0D',
  card: '#16171A',
  cardLight: '#1E2025',
  textPrimary: '#F5F5F7',
  textSecondary: '#8A919E',
  textMuted: '#505664',
  accent: '#0052FF',
  protein: '#05C168',
  carbs: '#FFB237',
  fat: '#A36EFD',
  separator: '#1E2025',
  ringTrack: '#1E2025',
  success: '#05C168',
  danger: '#CF202F',
};

/* ── Light palette (Coinbase-inspired) ───────────────── */
export const lightColors: ThemeColors = {
  bg: '#FFFFFF',
  card: '#F7F8FA',
  cardLight: '#EFF2F5',
  textPrimary: '#0A0B0D',
  textSecondary: '#5B616E',
  textMuted: '#98A1B3',
  accent: '#0052FF',
  protein: '#05C168',
  carbs: '#F0A500',
  fat: '#8A5CF5',
  separator: '#E8ECEF',
  ringTrack: '#EFF2F5',
  success: '#05C168',
  danger: '#CF202F',
};

/* ── Spacing scale ───────────────────────────────────── */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 32,
} as const;

/* ── Border-radius scale ─────────────────────────────── */
export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  full: 999,
} as const;

/* ── Shadow factory ──────────────────────────────────── */
export const createShadows = (isDark: boolean) => ({
  card: Platform.select({
    ios: {
      shadowColor: isDark ? '#000' : '#0A0B0D',
      shadowOpacity: isDark ? 0.25 : 0.06,
      shadowRadius: isDark ? 8 : 6,
      shadowOffset: { width: 0, height: isDark ? 2 : 2 },
    },
    android: { elevation: isDark ? 3 : 2 },
    default: {},
  }),
} as const);
