// Design tokens. The color palettes + live `colors` proxy live in ./palettes
// (standalone, to avoid a require cycle with ThemeContext); re-exported here so
// existing `import { colors, ... } from '../theme'` call sites keep working.
export {
  lightColors,
  darkColors,
  colors,
  setActiveColors,
  getActiveColors,
  type Colors,
  type ColorScheme,
} from './palettes';

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const radius = {
  sm: 8,
  md: 14,
  lg: 22,
  card: 20, // standard card corner (warm, lifted cards)
  pill: 999,
} as const;

// Plus Jakarta Sans for UI text; JetBrains Mono for numbers (reflex time,
// streak, XP, countdown, day counts) so they read as measurements. Per-weight
// font files (RN doesn't synthesize weights), loaded in App.tsx.
export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
  mono: 'JetBrainsMono_700Bold',
  monoMedium: 'JetBrainsMono_500Medium',
} as const;

// Type scale with baked-in line-heights for consistent vertical rhythm.
// `largeTitle` heads a screen; `overline` is the letter-spaced uppercase label
// above grouped content; `display` is reserved for hero numbers.
export const typography = {
  // Big statement for the greeting + every screen title. The scale contrast
  // (one large line, quiet supporting text) is the point — don't scale
  // supporting text up to match.
  largeTitle: { fontSize: 38, fontFamily: fonts.extrabold, letterSpacing: -0.8, lineHeight: 44 },
  display: { fontSize: 32, fontFamily: fonts.extrabold, letterSpacing: -0.8, lineHeight: 38 },
  title: { fontSize: 24, fontFamily: fonts.bold, letterSpacing: -0.4, lineHeight: 30 },
  heading: { fontSize: 18, fontFamily: fonts.semibold, letterSpacing: -0.2, lineHeight: 24 },
  body: { fontSize: 16, fontFamily: fonts.regular, lineHeight: 24 },
  label: { fontSize: 14, fontFamily: fonts.semibold, lineHeight: 20 },
  caption: { fontSize: 13, fontFamily: fonts.medium, lineHeight: 18 },
  overline: { fontSize: 12, fontFamily: fonts.semibold, letterSpacing: 1.2, lineHeight: 16 },
} as const;

// Soft, warm-tinted elevation. `card` is the default lift for surface cards —
// diffuse and low-contrast so cards float off the warm ground without a border.
export const shadows = {
  sm: {
    shadowColor: '#1E1B2E',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  card: {
    shadowColor: '#1E1B2E',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 2,
  },
  md: {
    shadowColor: '#1E1B2E',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 5,
  },
} as const;

// Theme provider + hooks (kept in a separate .tsx for JSX). Re-exported here so
// screens can `import { colors, useThemedStyles } from '../theme'`.
export {
  ThemeProvider,
  useTheme,
  useColors,
  useThemeScheme,
  useThemedStyles,
} from './ThemeContext';
