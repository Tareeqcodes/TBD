// Color palettes + the live `colors` proxy, in a standalone module.
//
// This lives OUTSIDE index.ts on purpose: index.ts re-exports ThemeContext, and
// ThemeContext needs the palettes. If the palettes lived in index.ts that would
// be a require cycle (index -> ThemeContext -> index), and Metro hoists the
// re-export's require to the top of index.ts — so ThemeContext would read
// `lightColors` before it was assigned (undefined), crashing in light mode.
// Keeping palettes here means ThemeContext imports a fully-initialized module.
//
// STUDIO direction (1A redesign): paper ground, near-black INK for text /
// borders / primary pills, an electric LIME primary accent and a CORAL energy
// accent. Neobrutalist "sticker" language — solid ink borders + hard offset
// shadows (built from `borderStrong` in the shared components).
//
// Token notes:
//  - `accent` is the primary ACTION color and is INK (dark) — the "Tap to
//    speak" / "Next cue" pills read as solid ink. It inverts to cream in dark.
//  - `lime` (+ `onLime`) is the electric primary accent: cue cards, "Say it
//    like this", selected states, waveform, tab pill.
//  - `coral` is the energy accent: streak, "still slippery", badges, the live
//    record dot. `amber*`/`record` are repointed to coral so existing
//    progress/achievement/record call sites become coral with no churn.
//  - `borderStrong` doubles as the sticker outline AND the offset-shadow color.

export const lightColors = {
  background: '#FDFBF4', // paper — never pure white
  surface: '#FFFFFF', // cards sit on top of the paper
  surfaceAlt: '#F0EDE2', // inactive states, empty heatmap cells (= surfaceTint)
  surfaceTint: '#F0EDE2',
  border: '#E3DFD2', // faint hairline (dividers)
  borderStrong: '#171512', // sticker outline + offset-shadow color

  text: '#171512', // ink — headings, primary text, primary pills
  textMuted: '#57534A',
  textFaint: '#736E63', // tertiary — darkened from #8C877C to clear WCAG AA on paper

  // Primary ACTION color = ink (dark). Buttons/tabs/selection resolve dark.
  accent: '#171512',
  accentSoft: '#F0EDE2', // neutral tint (decorative surfaces)
  onAccent: '#FDFBF4', // paper text/icons on the ink action color

  // LIME — electric primary accent.
  lime: '#C8F04A',
  onLime: '#171512', // ink text/icons on lime

  // CORAL — energy accent (streak, urgency, badges, live record dot).
  coral: '#FF7A4D',

  // AMBER — repointed to coral so progress/achievement usages read coral.
  amber: '#FF7A4D',
  amberSoft: '#FFE9DF',

  // RECORD — recording state (the live dot). Coral in Studio.
  record: '#FF7A4D',

  // Locked / "coming soon" surfaces.
  locked: '#F0EDE2',
  lockedText: '#8C877C',
} as const;

export type ColorScheme = 'light' | 'dark';
// A writable map of the same keys (proxy/dark palette use string values).
export type Colors = { -readonly [K in keyof typeof lightColors]: string };

// Studio-dark (derived): warm near-black paper, lifted surfaces, cream ink so
// primary pills invert to a cream fill with dark text. Lime/coral unchanged.
// `borderStrong` becomes cream so the sticker outline + offset shadow read on
// the dark ground. (The design doc only shows Studio in light; this is our
// consistent dark interpretation — the separate "Aurora" direction is not built.)
export const darkColors: Colors = {
  background: '#171512',
  surface: '#221E19',
  surfaceAlt: '#2B261F',
  surfaceTint: '#2B261F',
  border: '#332C23',
  borderStrong: '#FDFBF4', // cream sticker outline + offset-shadow color

  text: '#FDFBF4',
  textMuted: '#B8B0A4',
  textFaint: '#857C6E',

  accent: '#FDFBF4', // action color inverts to cream on dark
  accentSoft: '#2B261F',
  onAccent: '#171512', // dark text on the cream action fill

  lime: '#C8F04A',
  onLime: '#171512',

  coral: '#FF7A4D',

  amber: '#FF7A4D',
  amberSoft: '#3A2A1E',

  record: '#FF7A4D',

  locked: '#221E19',
  lockedText: '#857C6E',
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
