/**
 * HTTP range parsing for audio streaming (FR-040 seek, research.md §4).
 * Pure functions, so the tricky cases are unit-tested without a server.
 */

export type ByteRange = { start: number; end: number };

export type RangeParseResult =
  | { kind: 'full' }
  | { kind: 'partial'; range: ByteRange }
  | { kind: 'unsatisfiable' };

export const FULL: RangeParseResult = { kind: 'full' };
export const UNSATISFIABLE: RangeParseResult = { kind: 'unsatisfiable' };

/**
 * Parses `Range: bytes=...` for a file of `size` bytes.
 * - no header → the whole file
 * - `bytes=start-end` / `bytes=start-` → inclusive range, end clamped
 * - `bytes=-suffix` → the last `suffix` bytes
 * - a start at/after EOF, an inverted range, a zero-length suffix or several
 *   ranges (never used by `<audio>`) → 416
 */
export function parseRangeHeader(header: string | null | undefined, size: number): RangeParseResult {
  if (header === null || header === undefined || header.trim() === '') return FULL;

  const match = /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match) return UNSATISFIABLE;

  const rawStart = match[1] ?? '';
  const rawEnd = match[2] ?? '';
  if (rawStart === '' && rawEnd === '') return UNSATISFIABLE;

  if (rawStart === '') {
    const suffix = Number(rawEnd);
    if (!Number.isSafeInteger(suffix) || suffix <= 0 || size === 0) return UNSATISFIABLE;
    return { kind: 'partial', range: { start: Math.max(0, size - suffix), end: size - 1 } };
  }

  const start = Number(rawStart);
  if (!Number.isSafeInteger(start) || start < 0 || start >= size) return UNSATISFIABLE;

  const end = rawEnd === '' ? size - 1 : Math.min(Number(rawEnd), size - 1);
  if (!Number.isSafeInteger(end) || end < start) return UNSATISFIABLE;

  return { kind: 'partial', range: { start, end } };
}

/** The `Content-Range` value for a 206 response. */
export function contentRangeHeader(range: ByteRange, size: number): string {
  return `bytes ${range.start}-${range.end}/${size}`;
}

/** The `Content-Range` value for a 416 response. */
export function unsatisfiedContentRangeHeader(size: number): string {
  return `bytes */${size}`;
}
