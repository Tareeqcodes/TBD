// Color palettes + the live `colors` proxy, in a standalone module.
//
// This lives OUTSIDE index.ts on purpose: index.ts re-exports ThemeContext, and
// ThemeContext needs the palettes. If the palettes lived in index.ts that would
// be a require cycle (index -> ThemeContext -> index), and Metro hoists the
// re-export's require to the top of index.ts — so ThemeContext would read
// `lightColors` before it was assigned (undefined), crashing in light mode.
// Keeping palettes here means ThemeContext imports a fully-initialized module.

// Light: calm and clean — white surfaces, soft lavender cards, thin borders.
export const lightColors = {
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

export type ColorScheme = 'light' | 'dark';
// A writable map of the same keys (proxy/dark palette use string values).
export type Colors = { -readonly [K in keyof typeof lightColors]: string };

// Dark: deep indigo-black surfaces, brighter accent so it pops, soft-tinted
// semantic backgrounds. Keys mirror lightColors exactly.
export const darkColors: Colors = {
  background: '#131019', // deep indigo-black
  surface: '#1C1926', // raised card
  surfaceAlt: '#252230',
  border: '#2C2838',
  borderStrong: '#3B3650',

  text: '#EEECF7', // near-white, lavender-tinted
  textMuted: '#A6A1BC',
  textFaint: '#6F6A83',

  accent: '#A79EFF', // brighter indigo for contrast on dark
  accentSoft: '#272249', // deep indigo fill
  onAccent: '#17141F', // dark ink reads on the bright accent

  record: '#F2666E',

  success: '#3CCB9E',
  successSoft: '#153229',
  warning: '#E3A748',
  warningSoft: '#3A2D15',

  locked: '#1C1926',
  lockedText: '#6F6A83',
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
