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

export const typography = {
  display: { fontSize: 32, fontWeight: '700' as const, letterSpacing: -0.5 },
  title: { fontSize: 23, fontWeight: '700' as const },
  heading: { fontSize: 18, fontWeight: '600' as const },
  body: { fontSize: 15, fontWeight: '400' as const },
  label: { fontSize: 14, fontWeight: '600' as const },
  caption: { fontSize: 12, fontWeight: '400' as const },
} as const;
