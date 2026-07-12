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
  pill: 999,
} as const;

// Plus Jakarta Sans — friendly, modern, geometric-humanist. Per-weight font
// files (RN doesn't synthesize weights for custom fonts), loaded in App.tsx.
export const fonts = {
  regular: 'PlusJakartaSans_400Regular',
  medium: 'PlusJakartaSans_500Medium',
  semibold: 'PlusJakartaSans_600SemiBold',
  bold: 'PlusJakartaSans_700Bold',
  extrabold: 'PlusJakartaSans_800ExtraBold',
} as const;

export const typography = {
  display: { fontSize: 32, fontFamily: fonts.extrabold, letterSpacing: -0.8 },
  title: { fontSize: 23, fontFamily: fonts.bold, letterSpacing: -0.4 },
  heading: { fontSize: 18, fontFamily: fonts.semibold, letterSpacing: -0.2 },
  body: { fontSize: 15, fontFamily: fonts.regular },
  label: { fontSize: 14, fontFamily: fonts.semibold },
  caption: { fontSize: 12, fontFamily: fonts.medium },
} as const;

// One or two soft elevation levels for depth (vs. the old flat hairline look).
export const shadows = {
  sm: {
    shadowColor: '#231F47',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  md: {
    shadowColor: '#2A2363',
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
