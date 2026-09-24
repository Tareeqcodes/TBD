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
  sm: 10,
  md: 16,
  lg: 22,
  card: 24, // standard sticker card corner (chunky, Studio)
  xl: 26, // hero cards / large sticker surfaces
  pill: 999,
} as const;

// Gabarito for UI text (the Studio display face); JetBrains Mono for numbers
// (reflex time, streak, countdown, day counts) so they read as measurements.
// Per-weight font files (RN doesn't synthesize weights), loaded in App.tsx.
export const fonts = {
  regular: 'Gabarito_400Regular',
  medium: 'Gabarito_500Medium',
  semibold: 'Gabarito_600SemiBold',
  bold: 'Gabarito_700Bold',
  extrabold: 'Gabarito_800ExtraBold',
  black: 'Gabarito_900Black',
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
  largeTitle: { fontSize: 34, fontFamily: fonts.extrabold, letterSpacing: -1.1, lineHeight: 38 },
  display: { fontSize: 32, fontFamily: fonts.extrabold, letterSpacing: -1, lineHeight: 36 },
  title: { fontSize: 24, fontFamily: fonts.bold, letterSpacing: -0.5, lineHeight: 30 },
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
    shadowColor: '#171512',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 1,
  },
  card: {
    shadowColor: '#171512',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.06,
    shadowRadius: 16,
    elevation: 2,
  },
  md: {
    shadowColor: '#171512',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 5,
  },
  // Soft diffuse lift for the ink "Tap to speak" / primary pills (Studio uses a
  // soft drop under the ink pill, not a hard sticker edge).
  lift: {
    shadowColor: '#171512',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.24,
    shadowRadius: 20,
    elevation: 8,
  },
} as const;

/**
 * The neobrutalist "sticker" offset shadow — a hard, no-blur drop the same
 * color as the outline. RN 0.85 supports the CSS `boxShadow` string on both
 * platforms. Call inside a `useThemedStyles` factory with `colors.borderStrong`
 * so it inverts (ink in light, cream in dark).
 *   sticker: { ...stickerShadow(colors.borderStrong) }
 */
export const stickerShadow = (color: string, dx = 4, dy = 4) =>
  ({ boxShadow: `${dx}px ${dy}px 0 ${color}` }) as const;

/**
 * Fixed ink — NOT theme-dependent. `colors.borderStrong` intentionally
 * inverts to cream in dark mode so ink-BACKGROUND elements (cards, chips on
 * `colors.surface`/`surfaceAlt`) keep their outline visible against a dark
 * surface. But `colors.lime`/`colors.coral` are the SAME hex in both palettes,
 * so an element with a fixed lime/coral background must use this fixed INK
 * for its sticker outline/shadow too — pairing it with `colors.borderStrong`
 * instead turns the outline cream in dark mode, which just looks broken
 * rather than "themed" (the lime/coral fill doesn't change, only its border
 * would). Use `colors.borderStrong` only when the element's own background
 * also flips with the theme.
 */
export const INK = '#171512';

// Theme provider + hooks (kept in a separate .tsx for JSX). Re-exported here so
// screens can `import { colors, useThemedStyles } from '../theme'`.
export {
  ThemeProvider,
  useTheme,
  useColors,
  useThemeScheme,
  useThemedStyles,
} from './ThemeContext';
