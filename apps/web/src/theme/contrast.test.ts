import { describe, expect, it } from 'vitest';
import {
  AA_TEXT_CONTRAST,
  adjustAccentForContrast,
  contrastRatio,
  hexToHsl,
  mixHex,
  parseHex,
  readableTextColor,
  relativeLuminance,
  tintNeutral,
  toHex,
} from './contrast.ts';

/**
 * US10#3 / T138: pure WCAG 2.1 maths and the accent auto-adjust.
 * Nothing here touches the DOM, so it runs in the web unit-test project.
 */
describe('WCAG colour maths', () => {
  it('parses and formats #rrggbb colours', () => {
    expect(parseHex('#2f5bd3')).toEqual({ r: 47, g: 91, b: 211 });
    expect(parseHex('2f5bd3')).toEqual({ r: 47, g: 91, b: 211 });
    expect(parseHex('#abc')).toBeNull();
    expect(parseHex('red')).toBeNull();
    expect(toHex({ r: 47, g: 91, b: 211 })).toBe('#2f5bd3');
  });

  it('computes relative luminance and the 21:1 / 1:1 extremes', () => {
    expect(relativeLuminance('#000000')).toBe(0);
    expect(relativeLuminance('#ffffff')).toBe(1);
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(contrastRatio('#2f5bd3', '#2f5bd3')).toBeCloseTo(1, 5);
    // Symmetric.
    expect(contrastRatio('#ffffff', '#2f5bd3')).toBeCloseTo(contrastRatio('#2f5bd3', '#ffffff'), 10);
  });

  it('picks the readable text colour for a background', () => {
    expect(readableTextColor('#2f5bd3')).toBe('#ffffff');
    expect(readableTextColor('#f6f7f8')).toBe('#111417');
  });

  it('mixes towards a target colour', () => {
    expect(mixHex('#000000', '#ffffff', 0.5)).toBe('#808080');
    expect(mixHex('#000000', '#ffffff', 0)).toBe('#000000');
    expect(mixHex('#000000', '#ffffff', 1)).toBe('#ffffff');
  });
});

describe('accent auto-adjust (US10#3)', () => {
  it('leaves an accent that already passes AA unchanged', () => {
    const result = adjustAccentForContrast('#1f6f43', '#f5f7f5', 'light');
    expect(result.color).toBe('#1f6f43');
    expect(result.adjusted).toBe(false);
    expect(result.contrast).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
  });

  it('darkens a too-light accent in light mode until it passes', () => {
    const result = adjustAccentForContrast('#f2f2f2', '#ffffff', 'light');
    expect(result.adjusted).toBe(true);
    expect(result.color).not.toBe('#f2f2f2');
    expect(result.contrast).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
    expect(contrastRatio(result.text, result.color)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
  });

  it('lightens a too-dark accent in dark mode until it passes', () => {
    const result = adjustAccentForContrast('#101010', '#15181b', 'dark');
    expect(result.adjusted).toBe(true);
    expect(result.contrast).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
    expect(contrastRatio(result.text, result.color)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
  });

  it('always returns readable text for the adjusted shade', () => {
    for (const accent of ['#ffff00', '#000000', '#ff00ff', '#00ffff', '#f2f2f2']) {
      const light = adjustAccentForContrast(accent, '#f6f7f8', 'light');
      expect(light.contrast).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
      expect(contrastRatio(light.text, light.color)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);

      const dark = adjustAccentForContrast(accent, '#15181b', 'dark');
      expect(dark.contrast).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
      expect(contrastRatio(dark.text, dark.color)).toBeGreaterThanOrEqual(AA_TEXT_CONTRAST);
    }
  });
});

describe('neutral tone derivation', () => {
  it('keeps a neutral tone exactly as it is', () => {
    expect(tintNeutral('#f6f7f8', 'neutral')).toBe('#f6f7f8');
  });

  it('moves greys to a cool or warm hue without changing lightness', () => {
    const cool = tintNeutral('#808080', 'cool');
    const warm = tintNeutral('#808080', 'warm');
    const coolHsl = hexToHsl(cool);
    const warmHsl = hexToHsl(warm);
    const base = hexToHsl('#808080');

    if (coolHsl === null || warmHsl === null || base === null) throw new Error('invalid colour');
    expect(Math.abs(coolHsl.h - 212)).toBeLessThanOrEqual(5);
    expect(Math.abs(warmHsl.h - 32)).toBeLessThanOrEqual(5);
    expect(coolHsl.l).toBeCloseTo(base.l, 1);
    expect(warmHsl.l).toBeCloseTo(base.l, 1);
    expect(cool).not.toBe(warm);
    expect(coolHsl.s).toBeLessThanOrEqual(0.16);
  });

  it('tints near-white backgrounds just enough to be visible', () => {
    const cool = tintNeutral('#ffffff', 'cool');
    const warm = tintNeutral('#ffffff', 'warm');
    const channels = (value: string) => {
      const hsl = hexToHsl(value);
      if (hsl === null) throw new Error('invalid colour');
      return hsl;
    };
    // A nearly white colour loses hue precision in 8-bit sRGB, so assert the
    // direction of the tint (blue-ish vs red-ish) and its subtlety.
    expect(Number.parseInt(cool.slice(5, 7), 16)).toBeGreaterThan(Number.parseInt(cool.slice(1, 3), 16));
    expect(Number.parseInt(warm.slice(1, 3), 16)).toBeGreaterThan(Number.parseInt(warm.slice(5, 7), 16));
    expect(channels(cool).s).toBeGreaterThan(0);
    expect(channels(cool).s).toBeLessThanOrEqual(0.16);
    expect(channels(warm).s).toBeLessThanOrEqual(0.16);
  });
});
