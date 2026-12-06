import { describe, expect, it } from 'vitest';
import {
  searchQuerySchema,
  TRACK_LIST_DEFAULTS,
  TRACK_SORT_FIELDS,
  trackListQuerySchema,
  trackPropertiesSchema,
  trackSchema,
} from './track.schema.ts';

const track = {
  id: 1,
  path: 'Rock/1990s/Song A.mp3',
  name: 'Song A.mp3',
  format: 'mp3',
  durationMs: 252_000,
  title: 'Song A',
  artist: 'Artist X',
  album: 'Album 1',
  year: 1994,
  addedAt: '2026-12-05T10:00:00.000Z',
  modifiedAt: '2026-12-05T10:00:00.000Z',
};

describe('TRACK_SORT_FIELDS', () => {
  it('is the 20-field whitelist from the contract', () => {
    expect(TRACK_SORT_FIELDS).toHaveLength(20);
    expect(TRACK_SORT_FIELDS).toContain('lastPlayed');
    expect(TRACK_SORT_FIELDS).toContain('fileSize');
  });
});

describe('trackListQuerySchema', () => {
  it('applies defaults and coerces query strings', () => {
    const parsed = trackListQuerySchema.parse({ page: '2', pageSize: '25' });
    expect(parsed.page).toBe(2);
    expect(parsed.pageSize).toBe(25);
    expect(parsed.sortBy).toBe(TRACK_LIST_DEFAULTS.sortBy);
    expect(parsed.sortDir).toBe(TRACK_LIST_DEFAULTS.sortDir);
  });

  it('rejects a sort field outside the whitelist and an unknown page size', () => {
    expect(trackListQuerySchema.safeParse({ sortBy: 'path; DROP TABLE tracks' }).success).toBe(false);
    expect(trackListQuerySchema.safeParse({ pageSize: '999' }).success).toBe(false);
  });
});

describe('trackSchema', () => {
  it('accepts an untagged track whose title falls back to the file name', () => {
    const parsed = trackSchema.parse({
      ...track,
      title: 'Song A.mp3',
      artist: null,
      album: null,
      year: null,
    });
    expect(parsed.title).toBe('Song A.mp3');
    expect(parsed.artist).toBeNull();
  });

  it('requires the identifying fields', () => {
    expect(trackSchema.safeParse({ ...track, id: 'one' }).success).toBe(false);
  });

  it('exposes the track, per-field sources and read-only file info in properties', () => {
    const properties = trackPropertiesSchema.parse({
      track,
      fields: [{ field: 'title', value: 'Song A', source: 'tag' }],
      file: {
        path: track.path,
        size: 4_000_000,
        format: 'mp3',
        bitrateKbps: 320,
        sampleRate: 44_100,
        durationMs: 252_000,
        addedAt: track.addedAt,
        modifiedAt: track.modifiedAt,
        playCount: 0,
        lastPlayedAt: null,
      },
    });
    expect(properties.fields[0]?.source).toBe('tag');
  });
});

describe('searchQuerySchema', () => {
  it('requires a term and caps the limit', () => {
    expect(searchQuerySchema.safeParse({ q: '   ' }).success).toBe(false);
    expect(searchQuerySchema.parse({ q: 'blue', limit: '10' }).limit).toBe(10);
    expect(searchQuerySchema.parse({ q: 'blue' }).limit).toBe(50);
  });
});
