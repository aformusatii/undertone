import type { Paginated, SearchResult, Track } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { DatabaseConnection } from '../../db/client.ts';
import { trackFields, tracks } from '../../db/schema.ts';
import { normalizeForSearch } from '../../index/scanner.ts';
import { createTestDatabase } from '../../test-support/db.ts';

/**
 * US5 acceptance scenarios 1–6: the sortable library table, quick filters and
 * the accent/case-insensitive search. Rows are inserted directly (the indexing
 * pipeline is covered by scanner.test.ts), which lets the tests pin exact
 * metadata, play counts and per-field overrides.
 */

let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;

type SeedTrack = {
  name: string;
  folder?: string;
  fields?: Partial<typeof tracks.$inferInsert>;
  /** Per-field overrides, written to track_fields with the given provenance. */
  overrides?: Partial<Record<string, { value: string; source: 'manual' | 'lookup' | 'ai' | 'auto' }>>;
};

const BASE_TIME = Date.parse('2026-01-01T10:00:00.000Z');

function searchTextFor(name: string, values: (string | null | undefined)[], folder: string): string {
  return normalizeForSearch([name, ...values.filter(Boolean), folder].join(' '));
}

function seedTrack(index: number, seed: SeedTrack): number {
  const folder = seed.folder ?? '';
  const tagTitle = seed.fields?.tagTitle ?? null;
  const fileName = seed.name;
  const values = [
    tagTitle,
    fileName,
    seed.fields?.tagArtist,
    seed.fields?.tagAlbum,
    seed.fields?.tagAlbumArtist,
    seed.fields?.tagGenre,
    seed.fields?.tagYear,
    seed.fields?.tagComposer,
  ];
  const row = connection.db
    .insert(tracks)
    .values({
      path: folder === '' ? fileName : `${folder}/${fileName}`,
      name: fileName,
      contentHash: `hash-${index}`,
      size: seed.fields?.size ?? 1_000 * index,
      mtimeMs: seed.fields?.mtimeMs ?? BASE_TIME,
      format: seed.fields?.format ?? 'mp3',
      durationMs: seed.fields?.durationMs ?? 180_000,
      bitrateKbps: seed.fields?.bitrateKbps ?? 128,
      sampleRate: seed.fields?.sampleRate ?? 44_100,
      tagTitle,
      tagArtist: seed.fields?.tagArtist ?? null,
      tagAlbum: seed.fields?.tagAlbum ?? null,
      tagAlbumArtist: seed.fields?.tagAlbumArtist ?? null,
      tagTrackNo: seed.fields?.tagTrackNo ?? null,
      tagDiscNo: seed.fields?.tagDiscNo ?? null,
      tagYear: seed.fields?.tagYear ?? null,
      tagGenre: seed.fields?.tagGenre ?? null,
      tagComposer: seed.fields?.tagComposer ?? null,
      tagComment: seed.fields?.tagComment ?? null,
      searchText: searchTextFor(fileName, values, folder),
      addedAt: seed.fields?.addedAt ?? new Date(BASE_TIME + index * 1_000).toISOString(),
      modifiedAt: seed.fields?.modifiedAt ?? new Date(BASE_TIME).toISOString(),
      playCount: seed.fields?.playCount ?? 0,
      lastPlayedAt: seed.fields?.lastPlayedAt ?? null,
    })
    .returning({ id: tracks.id })
    .get();

  const id = row?.id;
  if (id === undefined) throw new Error('Could not insert the test track');
  for (const [field, override] of Object.entries(seed.overrides ?? {}) as [
    typeof trackFields.$inferInsert.field,
    { value: string; source: 'manual' | 'lookup' | 'ai' | 'auto' },
  ][]) {
    connection.db
      .insert(trackFields)
      .values({ trackId: id, field, value: override.value, source: override.source })
      .run();
  }
  return id;
}

function seedLibrary(): void {
  seedTrack(1, {
    name: 'Alpha.mp3',
    folder: 'Rock/1990s',
    fields: {
      tagTitle: 'Alpha',
      tagArtist: 'Zed',
      tagAlbum: 'First Light',
      tagGenre: 'Rock',
      tagYear: '1994',
      tagTrackNo: '10',
      durationMs: 245_000,
      playCount: 5,
      lastPlayedAt: '2026-05-02T09:00:00.000Z',
    },
  });
  seedTrack(2, {
    name: 'Bravo.mp3',
    folder: 'Jazz',
    fields: {
      tagTitle: 'Bravo',
      tagArtist: 'Amy',
      tagAlbum: 'Second Wind',
      tagGenre: 'Jazz',
      tagYear: '2001',
      tagTrackNo: '2',
      durationMs: 100_000,
      playCount: 0,
    },
  });
  seedTrack(3, {
    name: 'Chișinău Rain.mp3',
    folder: 'Jazz/Late Night',
    fields: {
      tagTitle: 'Chișinău Rain',
      tagArtist: 'Câmpeanu',
      tagAlbum: 'Late Night',
      tagGenre: 'Jazz',
      tagYear: '2019',
      tagTrackNo: '3',
      durationMs: 200_000,
    },
  });
  // Acceptance 3: no title tag → the file name without extension is the Title.
  seedTrack(4, { name: 'live_set_2023-03-11.mp3', folder: 'To sort', fields: { durationMs: 30_000 } });
  // A manual edit beats every other source (FR-051, data-model.md §2).
  seedTrack(5, {
    name: 'Delta.mp3',
    folder: 'Rock',
    fields: { tagTitle: 'Delta (tag)', tagArtist: 'Tag Artist', tagAlbum: 'Tag Album', tagGenre: 'Pop' },
    overrides: {
      title: { value: 'Delta (manual)', source: 'manual' },
      artist: { value: 'Manual Artist', source: 'manual' },
      album: { value: 'Manual Album', source: 'auto' },
    },
  });
  seedTrack(6, {
    name: 'Echo.mp3',
    folder: 'Rock',
    fields: { tagTitle: 'Echo', tagArtist: 'Amy', tagAlbum: 'Second Wind', tagGenre: 'Rock' },
  });
  seedTrack(7, { name: 'take-02.wav', folder: 'To sort', fields: { format: 'wav', durationMs: 12_000 } });
}

function get(pathname: string): Promise<Response> {
  return Promise.resolve(app.request(pathname));
}

async function listOk(query = ''): Promise<Paginated<Track>> {
  const response = await get(`/api/tracks${query}`);
  expect(response.status).toBe(200);
  return (await response.json()) as Paginated<Track>;
}

async function searchOk(query: string): Promise<SearchResult> {
  const response = await get(`/api/search${query}`);
  expect(response.status).toBe(200);
  return (await response.json()) as SearchResult;
}

beforeEach(() => {
  connection = createTestDatabase();
  seedLibrary();
  app = createApp({ db: connection.db, musicDir: '/music' });
});

afterEach(() => {
  connection.sqlite.close();
});

describe('GET /api/tracks', () => {
  it('returns the default page as a paginated envelope sorted by title', async () => {
    const page = await listOk();

    expect(page.page).toBe(1);
    expect(page.pageSize).toBe(50);
    expect(page.total).toBe(7);
    expect(page.totalPages).toBe(1);
    expect(page.data.map((track) => track.title)).toEqual([
      'Alpha',
      'Bravo',
      'Chișinău Rain',
      'Delta (manual)',
      'Echo',
      'live_set_2023-03-11',
      'take-02',
    ]);
  });

  it('paginates without repeating or losing rows', async () => {
    const first = await listOk('?pageSize=10&page=1');
    const second = await listOk('?pageSize=10&page=1');

    expect(first.data).toEqual(second.data);
    expect(first.totalPages).toBe(1);
    // The API's 50-row default is the largest size, so page 2 is empty.
    const empty = await listOk('?page=2');
    expect(empty.data).toHaveLength(0);
    expect(empty.page).toBe(2);
  });

  it('rejects a sort field that is not on the whitelist (never raw SQL)', async () => {
    for (const sortBy of ['title;DROP TABLE tracks', 'searchText', 'foo']) {
      const response = await get(`/api/tracks?sortBy=${encodeURIComponent(sortBy)}`);
      expect(response.status).toBe(400);
      const body = (await response.json()) as { error: { code: string; fields: Record<string, string> } };
      expect(body.error.code).toBe('VALIDATION_ERROR');
      expect(body.error.fields.sortBy).toBeDefined();
    }
    const badDirection = await get('/api/tracks?sortDir=sideways');
    expect(badDirection.status).toBe(400);
  });

  it('sorts by every whitelisted column and reverses on demand', async () => {
    const durations = await listOk('?sortBy=duration&sortDir=asc&pageSize=10');
    expect(durations.data.map((track) => track.durationMs)).toEqual([
      12_000, 30_000, 100_000, 180_000, 180_000, 200_000, 245_000,
    ]);

    const reversed = await listOk('?sortBy=duration&sortDir=desc&pageSize=10');
    expect(reversed.data.map((track) => track.durationMs)).toEqual([
      245_000, 200_000, 180_000, 180_000, 100_000, 30_000, 12_000,
    ]);

    // Numbers sort numerically, not lexically ("2" before "10").
    const trackNumbers = await listOk('?sortBy=trackNo&sortDir=asc&pageSize=10');
    expect(trackNumbers.data.slice(0, 3).map((track) => track.trackNo)).toEqual([2, 3, 10]);

    // Play count / last played are columns in the table (acceptance 1).
    const mostPlayed = await listOk('?sortBy=playCount&sortDir=desc');
    expect(mostPlayed.data[0]?.playCount).toBe(5);
    const lastPlayed = await listOk('?sortBy=lastPlayed&sortDir=desc');
    expect(lastPlayed.data[0]?.lastPlayedAt).toBe('2026-05-02T09:00:00.000Z');
  });

  it('filters by artist, album, genre and folder', async () => {
    const amy = await listOk('?artist=Amy');
    expect(amy.data.map((track) => track.title).sort()).toEqual(['Bravo', 'Echo']);

    const manualArtist = await listOk(`?artist=${encodeURIComponent('Manual Artist')}`);
    expect(manualArtist.data.map((track) => track.title)).toEqual(['Delta (manual)']);

    const album = await listOk(`?album=${encodeURIComponent('Second Wind')}`);
    expect(album.data.map((track) => track.title).sort()).toEqual(['Bravo', 'Echo']);

    const jazz = await listOk('?genre=jazz');
    expect(jazz.data.map((track) => track.title).sort()).toEqual(['Bravo', 'Chișinău Rain']);

    const folder = await listOk(`?folder=${encodeURIComponent('Jazz/Late Night')}`);
    expect(folder.data.map((track) => track.title)).toEqual(['Chișinău Rain']);

    const combined = await listOk('?genre=Rock&folder=Rock');
    expect(combined.data.map((track) => track.title).sort()).toEqual(['Echo']);
  });

  it('searches case- and accent-insensitively and matches file/folder names', async () => {
    const accent = await listOk(`?q=${encodeURIComponent('CHISINAU')}`);
    expect(accent.data.map((track) => track.title)).toEqual(['Chișinău Rain']);

    const accentInQuery = await listOk(`?q=${encodeURIComponent('Câmpeanu')}`);
    expect(accentInQuery.data.map((track) => track.title)).toEqual(['Chișinău Rain']);

    const fileName = await listOk('?q=LIVE_SET');
    expect(fileName.data.map((track) => track.title)).toEqual(['live_set_2023-03-11']);

    const folderName = await listOk(`?q=${encodeURIComponent('late night')}`);
    expect(folderName.data.map((track) => track.title)).toEqual(['Chișinău Rain']);

    // LIKE wildcards in the query are literal text, not patterns.
    const wildcard = await listOk(`?q=${encodeURIComponent('%')}`);
    expect(wildcard.total).toBe(0);
  });

  it('uses the effective display value (manual > auto > tag) and the untagged fallback', async () => {
    const library = await listOk('?pageSize=10');
    const delta = library.data.find((track) => track.path === 'Rock/Delta.mp3');
    expect(delta).toMatchObject({
      title: 'Delta (manual)',
      artist: 'Manual Artist',
      album: 'Manual Album',
    });

    const untagged = library.data.find((track) => track.path === 'To sort/live_set_2023-03-11.mp3');
    expect(untagged).toMatchObject({ title: 'live_set_2023-03-11', artist: null, album: null });
    expect(untagged).not.toHaveProperty('artwork');
  });
});

describe('GET /api/search', () => {
  it('requires a query and returns matches with the total before the limit', async () => {
    const missing = await get('/api/search');
    expect(missing.status).toBe(400);

    const result = await searchOk(`?q=${encodeURIComponent('second wind')}`);
    expect(result.total).toBe(2);
    expect(result.data.map((track) => track.title).sort()).toEqual(['Bravo', 'Echo']);

    const limited = await searchOk(`?q=${encodeURIComponent('second wind')}&limit=1`);
    expect(limited.total).toBe(2);
    expect(limited.data).toHaveLength(1);
  });

  it('matches title, artist, album, year, file name and folder name', async () => {
    for (const query of ['alpha', 'amy', 'second wind', '1994', 'take-02', 'to sort']) {
      const result = await searchOk(`?q=${encodeURIComponent(query)}`);
      expect(result.total).toBeGreaterThan(0);
    }
  });
});
