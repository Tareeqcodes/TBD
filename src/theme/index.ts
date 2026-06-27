// Design tokens — light theme with an indigo/purple accent, matching the
// onboarding mockup. Calm and clean: white surfaces, soft lavender cards,
// thin light borders.

export const colors = {
  background: '#FFFFFF',
  surface: '#F5F4FB', // soft lavender-gray card
  surfaceAlt: '#ECEBF6', // slightly deeper
  border: '#E7E5F1',
  borderStrong: '#D9D6EA',

  text: '#231F47', // deep indigo ink (primary)
  textMuted: '#5C5878', // secondary
  textFaint: '#9A97AD', // tertiary

  // Primary accent — actions / "go" states.
  accent: '#534AB7',
  accentSoft: '#EEEDFE',
  onAccent: '#FFFFFF', // text/icons on an accent fill

  // Recording / live pressure + flagged fillers.
  record: '#DB4F57',

  success: '#0F6E56',
  successSoft: '#E1F5EE',
  warning: '#BA7517',
  warningSoft: '#FAEEDA',

  // Locked / "coming soon" surfaces.
  locked: '#F1F0F7',
  lockedText: '#9A97AD',
} as const;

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
