// Design tokens for the Speech Retrieval Trainer.
// Calm, focused palette — this is a "reflex gym," not a noisy game.

export const colors = {
  background: '#0E1116',
  surface: '#181D25',
  surfaceAlt: '#202733',
  border: '#2A323F',

  text: '#F2F5F9',
  textMuted: '#94A1B2',
  textFaint: '#5C6677',

  // Primary accent — used for active actions / "go" states.
  accent: '#5B8DEF',
  accentSoft: '#1E2A44',

  // Recording / live pressure.
  record: '#EF5B6E',

  success: '#3FB87B',
  warning: '#E0A33C',

  // Locked / "coming soon" surfaces.
  locked: '#2A313C',
  lockedText: '#6B7686',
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
  display: { fontSize: 34, fontWeight: '700' as const, letterSpacing: -0.5 },
  title: { fontSize: 24, fontWeight: '700' as const },
  heading: { fontSize: 19, fontWeight: '600' as const },
  body: { fontSize: 16, fontWeight: '400' as const },
  label: { fontSize: 14, fontWeight: '600' as const },
  caption: { fontSize: 13, fontWeight: '400' as const },
} as const;
