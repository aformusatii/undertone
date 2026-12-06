import type { NeutralTone, ThemePreset, ThemeSettings } from '@app/shared';
import {
  AA_TEXT_CONTRAST,
  adjustAccentForContrast,
  mixHex,
  parseHex,
  tintNeutral,
  toHex,
} from './contrast.ts';

/**
 * The five themes of FR-005 / ux.md §1a. Each preset is a complete set of the
 * nine tokens for light and dark; a theme changes colours only, never imagery.
 *
 * Graphite is deliberately greys-only (including its danger token), which makes
 * it the most discreet option at work.
 */

export type ThemeMode = 'light' | 'dark';

export type ThemeTokens = {
  background: string;
  surface: string;
  border: string;
  borderSubtle: string;
  text: string;
  textMuted: string;
  accent: string;
  accentText: string;
  danger: string;
  selection: string;
};

type PresetTokens = { light: ThemeTokens; dark: ThemeTokens };

export const THEME_PRESET_LABELS: Record<ThemePreset, string> = {
  graphite: 'Graphite',
  blue: 'Blue',
  green: 'Green',
  amber: 'Amber',
  rose: 'Rose',
};

export const THEME_PRESET_HINTS: Record<ThemePreset, string> = {
  graphite: 'Greys only — the most discreet',
  blue: 'The default',
  green: 'Muted green',
  amber: 'Warm amber',
  rose: 'Muted rose',
};

export const THEME_PRESETS: Record<ThemePreset, PresetTokens> = {
  blue: {
    light: {
      background: '#f6f7f8',
      surface: '#ffffff',
      border: '#e3e6e9',
      borderSubtle: '#eef0f2',
      text: '#1d2125',
      textMuted: '#5c646c',
      accent: '#2f5bd3',
      accentText: '#ffffff',
      danger: '#b3261e',
      selection: '#eaf0fd',
    },
    dark: {
      background: '#15181b',
      surface: '#1c2024',
      border: '#2c3237',
      borderSubtle: '#242a2f',
      text: '#e6e9ec',
      textMuted: '#9aa3ab',
      accent: '#8fa9f3',
      accentText: '#15181b',
      danger: '#ffb4a8',
      selection: '#26314d',
    },
  },
  graphite: {
    light: {
      background: '#f5f5f5',
      surface: '#ffffff',
      border: '#e0e0e0',
      borderSubtle: '#ebebeb',
      text: '#181818',
      textMuted: '#5f5f5f',
      accent: '#272727',
      accentText: '#ffffff',
      danger: '#444444',
      selection: '#e8e8e8',
    },
    dark: {
      background: '#131313',
      surface: '#1b1b1b',
      border: '#2d2d2d',
      borderSubtle: '#242424',
      text: '#e8e8e8',
      textMuted: '#a1a1a1',
      accent: '#d4d4d4',
      accentText: '#171717',
      danger: '#c9c9c9',
      selection: '#2a2a2a',
    },
  },
  green: {
    light: {
      background: '#f5f7f5',
      surface: '#ffffff',
      border: '#dfe5df',
      borderSubtle: '#ebf0eb',
      text: '#1a211c',
      textMuted: '#56605a',
      accent: '#1f6f43',
      accentText: '#ffffff',
      danger: '#b3261e',
      selection: '#e6f2ea',
    },
    dark: {
      background: '#121714',
      surface: '#19201b',
      border: '#2a332d',
      borderSubtle: '#222a24',
      text: '#e3e9e4',
      textMuted: '#9aa89e',
      accent: '#78c99a',
      accentText: '#101713',
      danger: '#ffb4a8',
      selection: '#23392c',
    },
  },
  amber: {
    light: {
      background: '#faf7f2',
      surface: '#ffffff',
      border: '#e8e1d5',
      borderSubtle: '#f2ede5',
      text: '#221d15',
      textMuted: '#625b4e',
      accent: '#8a5300',
      accentText: '#ffffff',
      danger: '#b3261e',
      selection: '#f6ecda',
    },
    dark: {
      background: '#17140f',
      surface: '#1f1b15',
      border: '#332d23',
      borderSubtle: '#28231b',
      text: '#ece6db',
      textMuted: '#aaa292',
      accent: '#e0a33e',
      accentText: '#1a140a',
      danger: '#ffb4a8',
      selection: '#3a2f1d',
    },
  },
  rose: {
    light: {
      background: '#faf6f7',
      surface: '#ffffff',
      border: '#e9dfe2',
      borderSubtle: '#f3eaed',
      text: '#221a1d',
      textMuted: '#63595d',
      accent: '#a32a4e',
      accentText: '#ffffff',
      danger: '#b3261e',
      selection: '#f7e7ec',
    },
    dark: {
      background: '#171214',
      surface: '#1f181b',
      border: '#33272c',
      borderSubtle: '#282024',
      text: '#ece4e7',
      textMuted: '#aa9da2',
      accent: '#ec8fab',
      accentText: '#1a1114',
      danger: '#ffb4a8',
      selection: '#3a2530',
    },
  },
};

export type ResolvedTheme = {
  tokens: ThemeTokens;
  mode: ThemeMode;
  /** The accent the owner asked for, or null when the preset supplies it. */
  requestedAccent: string | null;
  /** The shade actually used for a custom accent (may be adjusted). */
  adjustedAccent: string | null;
  /** A short sentence when the accent had to be changed (US10#3). */
  note: string | null;
};

/** Tints the neutral tokens (background, surface, borders, selection). */
export function applyNeutralTone(tokens: ThemeTokens, tone: NeutralTone): ThemeTokens {
  return {
    ...tokens,
    background: tintNeutral(tokens.background, tone),
    surface: tintNeutral(tokens.surface, tone),
    border: tintNeutral(tokens.border, tone),
    borderSubtle: tintNeutral(tokens.borderSubtle, tone),
    selection: tintNeutral(tokens.selection, tone),
  };
}

/** A light/dark accent tint used for selected rows (kept subtle). */
function selectionFor(accent: string, background: string, mode: ThemeMode): string {
  return mode === 'light' ? mixHex(background, accent, 0.12) : mixHex(background, accent, 0.2);
}

/**
 * Resolves a saved theme (preset + optional custom accent and neutral tone) to
 * concrete tokens for the current mode. The theme is always safe: a custom
 * accent that would fail AA is replaced by the nearest passing shade.
 */
export function resolveTheme(selection: ThemeSettings, mode: ThemeMode): ResolvedTheme {
  const preset = THEME_PRESETS[selection.preset] ?? THEME_PRESETS.blue;
  let tokens: ThemeTokens = { ...preset[mode] };

  if (selection.neutralTone !== null) {
    tokens = applyNeutralTone(tokens, selection.neutralTone);
  }

  if (selection.accent === null) {
    return {
      tokens,
      mode,
      requestedAccent: null,
      adjustedAccent: null,
      note: null,
    };
  }

  const requested = toHex(parseHex(selection.accent) ?? { r: 0, g: 0, b: 0 });
  const adjustment = adjustAccentForContrast(requested, tokens.background, mode, AA_TEXT_CONTRAST);
  tokens = {
    ...tokens,
    accent: adjustment.color,
    accentText: adjustment.text,
    selection: selectionFor(adjustment.color, tokens.background, mode),
  };

  return {
    tokens,
    mode,
    requestedAccent: requested,
    adjustedAccent: adjustment.color,
    note: adjustment.adjusted
      ? `Adjusted to ${adjustment.color.toUpperCase()} so text stays readable (WCAG AA).`
      : null,
  };
}

/** The CSS variable names the provider writes (theme/tokens.css reads none). */
export const TOKEN_VARIABLES: Record<keyof ThemeTokens, string> = {
  background: '--ut-background',
  surface: '--ut-surface',
  border: '--ut-border',
  borderSubtle: '--ut-border-subtle',
  text: '--ut-text',
  textMuted: '--ut-text-muted',
  accent: '--ut-accent',
  accentText: '--ut-accent-text',
  danger: '--ut-danger',
  selection: '--ut-selection',
};
