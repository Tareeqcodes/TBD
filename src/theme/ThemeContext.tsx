import React, { createContext, useContext, useMemo } from 'react';
import { useColorScheme } from 'react-native';
import {
  lightColors,
  darkColors,
  setActiveColors,
  type Colors,
  type ColorScheme,
} from './palettes';
import { useAppStore, type ThemePreference } from '../store/useAppStore';

interface ThemeValue {
  scheme: ColorScheme;
  colors: Colors;
  preference: ThemePreference;
}

const ThemeContext = createContext<ThemeValue>({
  scheme: 'light',
  colors: lightColors as unknown as Colors,
  preference: 'system',
});

/**
 * Resolves the active scheme from the user's stored preference (or the OS when
 * set to "system"), points the `colors` proxy at the matching palette, and
 * exposes it via context so `useThemedStyles`/`useColors` re-render on change.
 */
export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const system = useColorScheme(); // 'light' | 'dark' | null
  const preference = useAppStore((s) => s.themePreference);

  const scheme: ColorScheme =
    preference === 'system' ? (system === 'dark' ? 'dark' : 'light') : preference;
  const palette = scheme === 'dark' ? darkColors : (lightColors as unknown as Colors);

  // Sync the proxy BEFORE children render so module-level `colors.x` reads and
  // StyleSheet factories built this pass see the current palette.
  setActiveColors(palette);

  const value = useMemo<ThemeValue>(
    () => ({ scheme, colors: palette, preference }),
    [scheme, palette, preference]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
  return useContext(ThemeContext);
}

export function useColors(): Colors {
  return useContext(ThemeContext).colors;
}

export function useThemeScheme(): ColorScheme {
  return useContext(ThemeContext).scheme;
}

/**
 * Build a value (typically a StyleSheet) from the active palette, memoized per
 * scheme. The factory reads the live `colors` proxy, so it need not take args.
 */
export function useThemedStyles<T>(factory: () => T): T {
  const scheme = useContext(ThemeContext).scheme;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(factory, [scheme]);
}
