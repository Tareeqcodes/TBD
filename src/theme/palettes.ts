// Color palettes + the live `colors` proxy, in a standalone module.
//
// This lives OUTSIDE index.ts on purpose: index.ts re-exports ThemeContext, and
// ThemeContext needs the palettes. If the palettes lived in index.ts that would
// be a require cycle (index -> ThemeContext -> index), and Metro hoists the
// re-export's require to the top of index.ts — so ThemeContext would read
// `lightColors` before it was assigned (undefined), crashing in light mode.
// Keeping palettes here means ThemeContext imports a fully-initialized module.
//
// WARM direction (E-Learning reference): a warm off-white ground, white cards
// that lift on soft shadow, near-black INK for text + primary actions, and a
// single warm AMBER accent reserved for progress/achievement only.
//
// Token note: `accent` is the primary ACTION color and is INK (dark) — so
// buttons/tabs/selection read dark, per the brief. Amber lives in its own
// `amber*` tokens and must ONLY mark progress/achievement (streak, XP, badges,
// completed heatmap). Never amber body text; ≤4 amber elements per screen.

export const lightColors = {
  background: '#F9F8F5', // warm off-white — never pure white
  surface: '#FFFFFF', // cards sit on top of the background
  surfaceAlt: '#F0EEE9', // inactive states, empty heatmap cells (= surfaceTint)
  surfaceTint: '#F0EEE9',
  border: '#ECEAE4', // faint; cards mostly rely on shadow now
  borderStrong: '#DDD9D1',

  text: '#1E1B2E', // ink — headings, primary text, primary buttons
  textMuted: '#5A5670', // inkSecondary
  textFaint: '#9A96AD', // inkTertiary — labels, captions, units

  // Primary ACTION color = ink (dark). Most former-accent usages (buttons,
  // tabs, selection, rings) resolve dark through this.
  accent: '#1E1B2E',
  accentSoft: '#F0EEE9', // neutral tint (decorative surfaces)
  onAccent: '#F9F8F5', // light text/icons on the ink action color

  // AMBER — progress / achievement ONLY.
  amber: '#F5A623',
  amberSoft: '#FDF0DA', // amber tint background
  amberDeep: '#7A4A0F', // text/icons on an amber fill

  // Recording / live pressure + flagged fillers.
  record: '#D64550',

  success: '#0F7B5A',
  successSoft: '#E4F2EC',
  warning: '#B8791B',
  warningSoft: '#F6EAD3',

  // Locked / "coming soon" surfaces.
  locked: '#F0EEE9',
  lockedText: '#9A96AD',
} as const;

export type ColorScheme = 'light' | 'dark';
// A writable map of the same keys (proxy/dark palette use string values).
export type Colors = { -readonly [K in keyof typeof lightColors]: string };

// Warm-dark: warm near-black grounds, cream INK (so primary actions invert to a
// light fill with dark text), amber unchanged in meaning. Keys mirror light.
export const darkColors: Colors = {
  background: '#17130F',
  surface: '#211C17',
  surfaceAlt: '#2B241D',
  surfaceTint: '#2B241D',
  border: '#332B22',
  borderStrong: '#463B2E',

  text: '#F4F0EA', // warm off-white
  textMuted: '#B4A99A',
  textFaint: '#7E7568',

  accent: '#F4F0EA', // action color inverts to light on dark
  accentSoft: '#2B241D',
  onAccent: '#17130F', // dark text on the light action fill

  amber: '#F7B24A',
  amberSoft: '#3A2A12',
  amberDeep: '#F2D3A0',

  record: '#F2707A',

  success: '#34C79B',
  successSoft: '#16352C',
  warning: '#E3A748',
  warningSoft: '#3A2D15',

  locked: '#211C17',
  lockedText: '#7E7568',
};

// The palette the proxy currently resolves against. ThemeProvider swaps this
// (synchronously, before children render) whenever the scheme changes.
let activePalette: Colors = lightColors as unknown as Colors;

/** Point the `colors` proxy at a palette. Called by ThemeProvider. */
export const setActiveColors = (palette: Colors) => {
  activePalette = palette;
};

/** The active palette — for non-React call sites that need a plain object. */
export const getActiveColors = (): Colors => activePalette;

/**
 * Live palette proxy. `colors.text` always resolves to the active theme's
 * value, so module-level reads and StyleSheet factories become theme-aware
 * without renaming every call site.
 */
export const colors: Colors = new Proxy({} as Colors, {
  get: (_target, key: string) => (activePalette as Record<string, string>)[key],
  ownKeys: () => Reflect.ownKeys(lightColors),
  getOwnPropertyDescriptor: () => ({ enumerable: true, configurable: true }),
}) as Colors;
