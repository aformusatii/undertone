import { DEFAULT_THEME_PRESET, type ThemeSettings } from '@app/shared';
import { useQuery } from '@tanstack/react-query';
import { createContext, type ReactNode, useContext, useEffect, useMemo, useState } from 'react';
import { settingsQueryOptions } from '@/features/settings/api/settings.queries.ts';
import { type Density, loadDeviceState, saveDeviceState, type ThemeMode } from '@/player/device-state.ts';
import { type ResolvedTheme, resolveTheme, type ThemeTokens, TOKEN_VARIABLES } from './presets.ts';

/**
 * Applies the shared colour theme and the per-device mode/density (US10#4/#5,
 * FR-005/FR-008). It is mounted in the app shell, so every screen — including
 * the player bar — reads the same tokens.
 *
 * - preset/accent/neutral tone come from Settings (server, all devices);
 * - mode (System/Light/Dark) and density live in localStorage per device;
 * - tokens are written as CSS variables; nothing but colours changes.
 */

const DEFAULT_SELECTION: ThemeSettings = {
  preset: DEFAULT_THEME_PRESET,
  accent: null,
  neutralTone: null,
};

export type ThemeContextValue = {
  /** The saved theme (server-shared). */
  selection: ThemeSettings;
  /** Applies a theme immediately; AppearanceSection then persists it. */
  setSelection: (next: ThemeSettings) => void;
  mode: ThemeMode;
  setMode: (mode: ThemeMode) => void;
  density: Density;
  setDensity: (density: Density) => void;
  /** Tokens for the current selection and effective mode. */
  resolved: ResolvedTheme;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function systemPrefersDark(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;
}

function sameTheme(first: ThemeSettings, second: ThemeSettings): boolean {
  return (
    first.preset === second.preset &&
    first.accent === second.accent &&
    first.neutralTone === second.neutralTone
  );
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const settings = useQuery(settingsQueryOptions);
  const [selection, setSelection] = useState<ThemeSettings>(() => settings.data?.theme ?? DEFAULT_SELECTION);
  const [device, setDevice] = useState(() => loadDeviceState());
  const [systemDark, setSystemDark] = useState(systemPrefersDark);

  // "System" follows the OS live, without a reload.
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const update = () => setSystemDark(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);

  // The server theme is the source of truth. Re-sync whenever it changes
  // (first load, a save confirmation, or the same owner on another device).
  const serverTheme = settings.data?.theme;
  useEffect(() => {
    if (!serverTheme) return;
    setSelection((current) => (sameTheme(current, serverTheme) ? current : serverTheme));
  }, [serverTheme]);

  const effectiveMode = device.mode === 'system' ? (systemDark ? 'dark' : 'light') : device.mode;
  const resolved = useMemo(() => resolveTheme(selection, effectiveMode), [selection, effectiveMode]);

  // Write the tokens on <html>: data-theme for presets, data-mode for CSS dark
  // variants and color-scheme, data-density for the compact table rows.
  const { tokens } = resolved;
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = selection.preset;
    root.dataset.mode = effectiveMode;
    root.dataset.themeMode = device.mode;
    root.dataset.density = device.density;
    for (const [token, variable] of Object.entries(TOKEN_VARIABLES)) {
      root.style.setProperty(variable, tokens[token as keyof ThemeTokens]);
    }
  }, [selection.preset, effectiveMode, device.mode, device.density, tokens]);

  const value = useMemo<ThemeContextValue>(
    () => ({
      selection,
      setSelection: (next) => setSelection(next),
      mode: device.mode,
      setMode: (mode) => setDevice(saveDeviceState({ mode })),
      density: device.density,
      setDensity: (density) => setDevice(saveDeviceState({ density })),
      resolved,
    }),
    [selection, device.mode, device.density, resolved],
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const value = useContext(ThemeContext);
  if (value === null) throw new Error('useTheme must be used inside <ThemeProvider>');
  return value;
}
