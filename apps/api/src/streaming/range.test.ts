import { describe, expect, it } from 'vitest';
import { contentRangeHeader, parseRangeHeader, unsatisfiedContentRangeHeader } from './range.ts';

describe('parseRangeHeader', () => {
  const size = 1000;

  it('returns the whole file when there is no Range header', () => {
    expect(parseRangeHeader(undefined, size).kind).toBe('full');
    expect(parseRangeHeader(null, size).kind).toBe('full');
    expect(parseRangeHeader('', size).kind).toBe('full');
  });

  it('parses a closed range', () => {
    expect(parseRangeHeader('bytes=0-99', size)).toEqual({ kind: 'partial', range: { start: 0, end: 99 } });
  });

  it('parses an open-ended range to EOF', () => {
    expect(parseRangeHeader('bytes=900-', size)).toEqual({
      kind: 'partial',
      range: { start: 900, end: 999 },
    });
  });

  it('clamps an end beyond EOF', () => {
    expect(parseRangeHeader('bytes=900-5000', size)).toEqual({
      kind: 'partial',
      range: { start: 900, end: 999 },
    });
  });

  it('parses a suffix range (last N bytes)', () => {
    expect(parseRangeHeader('bytes=-100', size)).toEqual({
      kind: 'partial',
      range: { start: 900, end: 999 },
    });
    expect(parseRangeHeader('bytes=-5000', size)).toEqual({ kind: 'partial', range: { start: 0, end: 999 } });
  });

  it('is case-insensitive and tolerates surrounding whitespace', () => {
    expect(parseRangeHeader(' Bytes=0-9 ', size)).toEqual({ kind: 'partial', range: { start: 0, end: 9 } });
  });

  it.each([
    'bytes=1000-',
    'bytes=1001-1002',
    'bytes=500-400',
    'bytes=-0',
    'bytes=-',
    'bytes=0-99,200-299',
    'items=0-99',
    'bytes=abc-def',
  ])('marks %j unsatisfiable', (header) => {
    expect(parseRangeHeader(header, size).kind).toBe('unsatisfiable');
  });

  it('handles an empty file and single-byte ranges', () => {
    expect(parseRangeHeader(undefined, 0).kind).toBe('full');
    expect(parseRangeHeader('bytes=0-0', 0).kind).toBe('unsatisfiable');
    expect(parseRangeHeader('bytes=0-0', 1)).toEqual({ kind: 'partial', range: { start: 0, end: 0 } });
  });
});

describe('Content-Range helpers', () => {
  it('formats partial and unsatisfied headers', () => {
    expect(contentRangeHeader({ start: 0, end: 99 }, 1000)).toBe('bytes 0-99/1000');
    expect(unsatisfiedContentRangeHeader(1000)).toBe('bytes */1000');
  });
});
