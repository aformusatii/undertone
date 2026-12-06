import type { ThemePreset, ThemeSettings } from '@app/shared';
import { describe, expect, it } from 'vitest';
import { AA_TEXT_CONTRAST, AA_UI_CONTRAST, contrastRatio, hexToHsl } from './contrast.ts';
import {
  applyNeutralTone,
  resolveTheme,
  THEME_PRESET_LABELS,
  THEME_PRESETS,
  type ThemeTokens,
  TOKEN_VARIABLES,
} from './presets.ts';

const PRESETS: ThemePreset[] = ['graphite', 'blue', 'green', 'amber', 'rose'];

function everyPair(tokens: ThemeTokens): Array<[string, string, string]> {
  return [
    ['text', tokens.text, tokens.background],
    ['text on surface', tokens.text, tokens.surface],
    ['muted text', tokens.textMuted, tokens.background],
    ['muted text on surface', tokens.textMuted, tokens.surface],
    ['text on selection', tokens.text, tokens.selection],
    ['accent text', tokens.accentText, tokens.accent],
    ['danger text', tokens.danger, tokens.surface],
    // The accent is the focus ring and selection indicator: non-text UI (3:1).
    ['accent as UI', tokens.accent, tokens.background],
  ];
}

const DEFAULT_THEME: ThemeSettings = { preset: 'blue', accent: null, neutralTone: null };

describe('theme presets (US10#1, T137)', () => {
  it('ships the five required presets with Blue as the default', () => {
    expect(Object.keys(THEME_PRESETS).sort()).toEqual([...PRESETS].sort());
    expect(Object.keys(THEME_PRESET_LABELS).sort()).toEqual([...PRESETS].sort());
    expect(resolveTheme(DEFAULT_THEME, 'light').tokens).toEqual(THEME_PRESETS.blue.light);
  });

  it('exposes CSS variables for every token', () => {
    expect(Object.keys(TOKEN_VARIABLES).sort()).toEqual(Object.keys(THEME_PRESETS.blue.light).sort());
    expect(new Set(Object.values(TOKEN_VARIABLES)).size).toBe(Object.keys(TOKEN_VARIABLES).length);
  });

  it.each(PRESETS)('meets WCAG AA in light and dark for %s', (preset) => {
    for (const mode of ['light', 'dark'] as const) {
      const tokens = THEME_PRESETS[preset][mode];
      for (const [label, foreground, background] of everyPair(tokens)) {
        const required = label.endsWith('as UI') ? AA_UI_CONTRAST : AA_TEXT_CONTRAST;
        expect(
          contrastRatio(foreground, background),
          `${preset}/${mode} ${label} (${foreground} on ${background})`,
        ).toBeGreaterThanOrEqual(required);
      }
    }
  });

  it('keeps Graphite greys-only, including its danger colour', () => {
    for (const mode of ['light', 'dark'] as const) {
      for (const [name, value] of Object.entries(THEME_PRESETS.graphite[mode])) {
        const rgb = value.slice(1);
        const channels = [rgb.slice(0, 2), rgb.slice(2, 4), rgb.slice(4, 6)].map((channel) =>
          Number.parseInt(channel, 16),
        );
        const spread = Math.max(...channels) - Math.min(...channels);
        // sRGB rounding can make a "grey" one or two steps uneven; a real hue
        // (even a subtle one) spreads much further.
        expect(spread, `graphite/${mode} ${name} is ${value}`).toBeLessThanOrEqual(3);
        const hsl = hexToHsl(value);
        if (hsl === null) throw new Error('invalid colour');
        expect(hsl.s, `graphite/${mode} ${name} is ${value}`).toBeLessThanOrEqual(0.05);
      }
    }
  });
});

describe('custom accent and neutral tone (US10#2/#3)', () => {
  it('applies a passing custom accent to the whole token set', () => {
    const resolved = resolveTheme({ preset: 'blue', accent: '#1f6f43', neutralTone: null }, 'light');
    expect(resolved.requestedAccent).toBe('#1f6f43');
    expect(resolved.adjustedAccent).toBe('#1f6f43');
    expect(resolved.tokens.accent).toBe('#1f6f43');
    expect(resolved.note).toBeNull();
    expect(contrastRatio(resolved.tokens.accentText, resolved.tokens.accent)).toBeGreaterThanOrEqual(
      AA_TEXT_CONTRAST,
    );
  });

  it('auto-adjusts a failing accent and explains it', () => {
    const resolved = resolveTheme({ preset: 'blue', accent: '#f2f2f2', neutralTone: null }, 'light');
    expect(resolved.tokens.accent).not.toBe('#f2f2f2');
    expect(resolved.note).toContain(resolved.tokens.accent.toUpperCase());
    expect(resolved.tokens.accent).toBe(resolved.adjustedAccent);
    expect(contrastRatio(resolved.tokens.accent, resolved.tokens.background)).toBeGreaterThanOrEqual(
      AA_TEXT_CONTRAST,
    );
    expect(contrastRatio(resolved.tokens.accentText, resolved.tokens.accent)).toBeGreaterThanOrEqual(
      AA_TEXT_CONTRAST,
    );
    expect(contrastRatio(resolved.tokens.text, resolved.tokens.selection)).toBeGreaterThanOrEqual(
      AA_TEXT_CONTRAST,
    );
  });

  it('derives a tinted neutral from each tone while keeping AA', () => {
    for (const tone of ['cool', 'neutral', 'warm'] as const) {
      const resolved = resolveTheme({ preset: 'blue', accent: null, neutralTone: tone }, 'light');
      expect(contrastRatio(resolved.tokens.text, resolved.tokens.background)).toBeGreaterThanOrEqual(
        AA_TEXT_CONTRAST,
      );
      expect(contrastRatio(resolved.tokens.textMuted, resolved.tokens.surface)).toBeGreaterThanOrEqual(
        AA_TEXT_CONTRAST,
      );

      if (tone === 'neutral') {
        expect(resolved.tokens.background).toBe(THEME_PRESETS.blue.light.background);
        continue;
      }

      const hsl = hexToHsl(resolved.tokens.background);
      if (hsl === null) throw new Error('invalid background');
      const expectedHue = tone === 'cool' ? 212 : 32;
      expect(Math.abs(hsl.h - expectedHue)).toBeLessThanOrEqual(3);
    }
  });

  it('keeps a custom accent readable in dark mode too', () => {
    const resolved = resolveTheme({ preset: 'graphite', accent: '#101010', neutralTone: 'cool' }, 'dark');
    expect(contrastRatio(resolved.tokens.accent, resolved.tokens.background)).toBeGreaterThanOrEqual(
      AA_TEXT_CONTRAST,
    );
    expect(contrastRatio(resolved.tokens.accentText, resolved.tokens.accent)).toBeGreaterThanOrEqual(
      AA_TEXT_CONTRAST,
    );
  });

  it('tints only the neutral tokens', () => {
    const plain = THEME_PRESETS.rose.light;
    const tinted = applyNeutralTone(plain, 'warm');
    expect(tinted.text).toBe(plain.text);
    expect(tinted.accent).toBe(plain.accent);
    expect(tinted.danger).toBe(plain.danger);
    expect(tinted.background).not.toBe(plain.background);
  });
});
