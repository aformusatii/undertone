import { describe, expect, it } from 'vitest';
import { historyListQuerySchema, playEventCreateSchema, playEventSchema } from './history.schema.ts';
import { lookupProposalSchema, METADATA_FIELDS, metadataPatchSchema } from './metadata.schema.ts';
import { createPlaylistFromFolderRequestSchema, playlistNameSchema } from './playlist.schema.ts';
import {
  createStationRequestSchema,
  radioUrlSchema,
  reorderStationsRequestSchema,
} from './station.schema.ts';

describe('radio station contract', () => {
  it('accepts http(s) URLs only', () => {
    expect(radioUrlSchema.parse('http://stream.example/radio.mp3')).toContain('http://');
    expect(radioUrlSchema.parse('https://stream.example/radio')).toContain('https://');
    for (const value of ['ftp://stream.example', 'javascript:alert(1)', 'not a url', '']) {
      expect(radioUrlSchema.safeParse(value).success).toBe(false);
    }
  });

  it('requires a name and defaults the check flag', () => {
    expect(
      createStationRequestSchema.parse({ name: '  Radio 1 ', url: 'https://r.example/live' }),
    ).toMatchObject({
      name: 'Radio 1',
      check: true,
    });
    expect(createStationRequestSchema.safeParse({ name: '', url: 'https://r.example' }).success).toBe(false);
  });

  it('reorders with positive ids', () => {
    expect(reorderStationsRequestSchema.safeParse({ stationIds: [1, 2, 3] }).success).toBe(true);
    expect(reorderStationsRequestSchema.safeParse({ stationIds: [0] }).success).toBe(false);
  });
});

describe('playlist contract', () => {
  it('trims names and rejects empty ones', () => {
    expect(playlistNameSchema.parse('  Focus  ')).toBe('Focus');
    expect(playlistNameSchema.safeParse('   ').success).toBe(false);
  });

  it('defaults a from-folder playlist name to the server-side folder name', () => {
    expect(createPlaylistFromFolderRequestSchema.parse({ folder: 'Jazz/Late Night' })).toEqual({
      folder: 'Jazz/Late Night',
    });
  });
});

describe('history contract', () => {
  it('requires exactly one reference for the chosen kind', () => {
    expect(playEventCreateSchema.safeParse({ kind: 'track', trackId: 3, deviceName: 'Laptop' }).success).toBe(
      true,
    );
    expect(playEventCreateSchema.safeParse({ kind: 'track', deviceName: 'Laptop' }).success).toBe(false);
    expect(
      playEventCreateSchema.safeParse({ kind: 'radio', stationId: 2, trackId: 3, deviceName: 'Phone' })
        .success,
    ).toBe(false);
  });

  it('derives kind in the response shape', () => {
    const event = playEventSchema.parse({
      id: 1,
      kind: 'radio',
      deviceName: 'Phone',
      startedAt: '2026-12-05T10:00:00.000Z',
      durationSeconds: 300,
    });
    expect(event.kind).toBe('radio');
  });

  it('validates date-only filters and page sizes', () => {
    expect(historyListQuerySchema.safeParse({ from: '2026-12-01' }).success).toBe(true);
    expect(historyListQuerySchema.safeParse({ from: '01/12/2026' }).success).toBe(false);
    expect(historyListQuerySchema.safeParse({ pageSize: '13' }).success).toBe(false);
  });
});

describe('metadata contract', () => {
  it('lists the ten editable fields from the data model', () => {
    expect(METADATA_FIELDS).toEqual([
      'title',
      'artist',
      'album',
      'albumArtist',
      'trackNo',
      'discNo',
      'year',
      'genre',
      'composer',
      'comment',
    ]);
  });

  it('accepts nullable patches (null clears an override)', () => {
    expect(metadataPatchSchema.parse({ title: 'New', year: null })).toEqual({ title: 'New', year: null });
  });

  it('defaults proposal fields to not accepted and never contains artwork', () => {
    const proposal = lookupProposalSchema.parse({
      fields: [{ field: 'artist', current: null, proposed: 'Artist X', source: 'lookup' }],
    });
    expect(proposal.fields[0]?.accepted).toBe(false);
    expect(proposal).not.toHaveProperty('artwork');
  });
});
