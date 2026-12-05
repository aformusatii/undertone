/**
 * WCAG 2.1 colour maths for the nine-token theme (FR-005, ux.md §1a, US10#3).
 *
 * Pure functions only: no DOM and no colour library. The theme resolver uses
 * them to (a) check that every preset meets AA in light and dark and (b) nudge
 * a custom accent until text on it and the accent itself stay readable.
 */

export type Rgb = { r: number; g: number; b: number };
export type Hsl = { h: number; s: number; l: number };

/** WCAG AA for normal text (also the target for an accent used as text). */
export const AA_TEXT_CONTRAST = 4.5;
/** WCAG AA for large text and UI components (borders, focus rings, controls). */
export const AA_UI_CONTRAST = 3;

const HEX_PATTERN = /^#?([0-9a-fA-F]{6})$/;
const WHITE = '#ffffff';
const NEAR_BLACK = '#111417';

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** `#rrggbb` (the `#` is optional) to channels; null for anything else. */
export function parseHex(value: string): Rgb | null {
  const match = HEX_PATTERN.exec(value.trim());
  if (match === null) return null;
  const hex = match[1] as string;
  return {
    r: Number.parseInt(hex.slice(0, 2), 16),
    g: Number.parseInt(hex.slice(2, 4), 16),
    b: Number.parseInt(hex.slice(4, 6), 16),
  };
}

export function toHex({ r, g, b }: Rgb): string {
  const channel = (value: number) =>
    Math.round(clamp(value, 0, 255))
      .toString(16)
      .padStart(2, '0');
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function channelLuminance(channel: number): number {
  const value = channel / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** Relative luminance 0–1 per WCAG 2.1. Invalid input is treated as black. */
export function relativeLuminance(value: string): number {
  const rgb = parseHex(value);
  if (rgb === null) return 0;
  return (
    0.2126 * channelLuminance(rgb.r) + 0.7152 * channelLuminance(rgb.g) + 0.0722 * channelLuminance(rgb.b)
  );
}

/** Contrast ratio 1–21 between two colours. */
export function contrastRatio(first: string, second: string): number {
  const a = relativeLuminance(first);
  const b = relativeLuminance(second);
  const lighter = Math.max(a, b);
  const darker = Math.min(a, b);
  return (lighter + 0.05) / (darker + 0.05);
}

/** Mixes `second` into `first`; weight 0 = first, 1 = second. */
export function mixHex(first: string, second: string, weight: number): string {
  const a = parseHex(first);
  const b = parseHex(second);
  if (a === null || b === null) return first;
  const w = clamp(weight, 0, 1);
  return toHex({
    r: a.r + (b.r - a.r) * w,
    g: a.g + (b.g - a.g) * w,
    b: a.b + (b.b - a.b) * w,
  });
}

/** White or near-black, whichever is more readable on `background`. */
export function readableTextColor(background: string): string {
  return contrastRatio(background, WHITE) >= contrastRatio(background, NEAR_BLACK) ? WHITE : NEAR_BLACK;
}

export type AccentAdjustment = {
  /** The shade that is actually used (the input when it already passes). */
  color: string;
  /** Readable text colour on that shade. */
  text: string;
  /** Contrast of the shade against the interface background. */
  contrast: number;
  /** True when the shade differs from the requested accent. */
  adjusted: boolean;
};

/**
 * Lightens (dark mode) or darkens (light mode) an accent until it reaches AA
 * against the interface background. The result is also safe as a button colour,
 * because `text` is picked from the two extremes and one of them always passes
 * once the accent/background pair does.
 */
export function adjustAccentForContrast(
  accent: string,
  background: string,
  mode: 'light' | 'dark',
  target = AA_TEXT_CONTRAST,
): AccentAdjustment {
  const parsed = parseHex(accent);
  if (parsed === null) {
    // Defensive: the contract already validates #rrggbb, so fall back to the
    // background's readable text colour rather than throwing in the UI.
    const fallback = toHex(parseHex(background) ?? { r: 0, g: 0, b: 0 });
    return { color: fallback, text: readableTextColor(fallback), contrast: 1, adjusted: true };
  }

  const original = toHex(parsed);
  const towards = mode === 'light' ? '#000000' : WHITE;
  let color = original;
  let current = contrastRatio(color, background);

  // 40 small steps keep the nearest passing shade; a custom accent is rarely
  // more than a few steps away. The extremes always pass against any
  // interface background, so the loop always terminates green.
  for (let step = 1; step <= 40 && current < target; step++) {
    color = mixHex(original, towards, step / 40);
    current = contrastRatio(color, background);
  }

  return {
    color,
    text: readableTextColor(color),
    contrast: current,
    adjusted: color.toLowerCase() !== original.toLowerCase(),
  };
}

export type NeutralTone = 'cool' | 'neutral' | 'warm';

const TONE_HUE: Record<Exclude<NeutralTone, 'neutral'>, number> = { cool: 212, warm: 32 };

export function hexToHsl(value: string): Hsl | null {
  const rgb = parseHex(value);
  if (rgb === null) return null;
  const r = rgb.r / 255;
  const g = rgb.g / 255;
  const b = rgb.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;

  let h = 0;
  let s = 0;
  if (delta !== 0) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = 60 * (((g - b) / delta) % 6);
    else if (max === g) h = 60 * ((b - r) / delta + 2);
    else h = 60 * ((r - g) / delta + 4);
  }
  if (h < 0) h += 360;
  return { h, s: clamp(s, 0, 1), l: clamp(l, 0, 1) };
}

export function hslToHex({ h, s, l }: Hsl): string {
  const chroma = (1 - Math.abs(2 * l - 1)) * s;
  const sector = (((h % 360) + 360) % 360) / 60;
  const x = chroma * (1 - Math.abs((sector % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (sector < 1) [r, g, b] = [chroma, x, 0];
  else if (sector < 2) [r, g, b] = [x, chroma, 0];
  else if (sector < 3) [r, g, b] = [0, chroma, x];
  else if (sector < 4) [r, g, b] = [0, x, chroma];
  else if (sector < 5) [r, g, b] = [x, 0, chroma];
  else [r, g, b] = [chroma, 0, x];
  const m = l - chroma / 2;
  return toHex({ r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 });
}

/**
 * Shifts a neutral colour to a cool or warm hue, keeping its lightness. The
 * saturation is capped so the result stays a quiet grey with a hint of tone.
 * `neutral` returns the colour unchanged.
 */
export function tintNeutral(value: string, tone: NeutralTone): string {
  if (tone === 'neutral') return toHex(parseHex(value) ?? { r: 0, g: 0, b: 0 });
  const hsl = hexToHsl(value);
  if (hsl === null) return value;
  return hslToHex({
    h: TONE_HUE[tone],
    // At high lightness a tiny saturation rounds away in 8-bit sRGB, so keep
    // enough chroma for the tone to be visible while staying a quiet grey.
    s: clamp(Math.max(hsl.s, 0.1), 0.1, 0.16),
    // Pure white has no hue at saturation: keep it just below white so the
    // tint is visible. Dark surfaces are already below this cap.
    l: Math.min(hsl.l, 0.97),
  });
}
