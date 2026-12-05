import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Settings, Track, TrackProperties } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { DatabaseConnection } from '../../db/client.ts';
import { trackFields, tracks } from '../../db/schema.ts';
import { normalizeForSearch } from '../../index/scanner.ts';
import { autoLookupTrack } from '../../metadata/auto-lookup.ts';
import { createTestDatabase } from '../../test-support/db.ts';
import { createTempMusicDir, FIXTURES_DIR, type TempMusicDir } from '../../test-support/music-dir.ts';
import { ensureSettingsRow, updateSettings } from '../settings/settings.repository.ts';

/**
 * US7 acceptance scenarios 1–9 (spec.md): properties with per-field provenance,
 * manual edits stored in the app, reset, bulk edit, reviewable lookups, AI on
 * demand only, automatic lookup filling gaps, and failure leaving values alone.
 *
 * MusicBrainz and the AI service are mocked through the injected `fetchImpl`;
 * no request leaves the test process.
 */

let music: TempMusicDir;
let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;
let fetchHandler: (url: string, init: RequestInit) => Promise<Response>;

const BASE_TIME = Date.parse('2026-01-02T10:00:00.000Z');

function musicBrainzAnswer(overrides: Record<string, unknown> = {}): Response {
  return new Response(
    JSON.stringify({
      recordings: [
        {
          title: 'Looked Up Title',
          'artist-credit': [{ name: 'Looked Up Artist' }],
          releases: [
            {
              title: 'Looked Up Album',
              date: '1998-03-01',
              'artist-credit': [{ name: 'Looked Up Artist' }],
              media: [{ position: 1, track: [{ number: '3' }] }],
            },
          ],
          tags: [{ name: 'jazz' }],
          ...overrides,
        },
      ],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

function aiAnswer(): Response {
  return new Response(
    JSON.stringify({
      choices: [
        {
          message: {
            content: JSON.stringify({
              fields: { title: 'AI Title', artist: 'AI Artist', album: 'AI Album' },
              explanation: 'The hint identifies the live recording.',
            }),
          },
        },
      ],
    }),
    { status: 200, headers: { 'Content-Type': 'application/json' } },
  );
}

beforeEach(() => {
  music = createTempMusicDir();
  connection = createTestDatabase();
  ensureSettingsRow(connection.db, music.root);
  fetchHandler = async () => musicBrainzAnswer();
  app = createApp({
    db: connection.db,
    musicDir: music.root,
    fetchImpl: ((input: string | URL | Request, init?: RequestInit) =>
      fetchHandler(String(input), init ?? {})) as typeof fetch,
    musicBrainzBaseUrl: 'https://mb.test/ws/2',
  });
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
});

function insertTrack(
  name: string,
  fields: Partial<typeof tracks.$inferInsert> = {},
  overrides: Partial<Record<string, { value: string; source: 'manual' | 'lookup' | 'ai' | 'auto' }>> = {},
): number {
  const tagTitle = fields.tagTitle ?? null;
  const searchText = normalizeForSearch(
    [tagTitle, name, fields.tagArtist, fields.tagAlbum, fields.tagGenre, fields.tagYear]
      .filter(Boolean)
      .join(' '),
  );
  const row = connection.db
    .insert(tracks)
    .values({
      path: name,
      name,
      contentHash: `hash-${name}`,
      size: 1_000_000,
      mtimeMs: BASE_TIME,
      format: 'mp3',
      durationMs: 200_000,
      bitrateKbps: 320,
      sampleRate: 44_100,
      tagTitle,
      tagArtist: fields.tagArtist ?? null,
      tagAlbum: fields.tagAlbum ?? null,
      tagAlbumArtist: fields.tagAlbumArtist ?? null,
      tagTrackNo: fields.tagTrackNo ?? null,
      tagDiscNo: fields.tagDiscNo ?? null,
      tagYear: fields.tagYear ?? null,
      tagGenre: fields.tagGenre ?? null,
      tagComposer: fields.tagComposer ?? null,
      tagComment: fields.tagComment ?? null,
      searchText,
      addedAt: '2026-01-02T10:00:00.000Z',
      modifiedAt: '2026-01-01T10:00:00.000Z',
      playCount: 4,
      lastPlayedAt: '2026-01-03T10:00:00.000Z',
      ...fields,
    })
    .returning({ id: tracks.id })
    .get();
  const id = row?.id;
  if (id === undefined) throw new Error('Could not insert the test track');
  for (const [field, entry] of Object.entries(overrides)) {
    if (!entry) continue;
    connection.db
      .insert(trackFields)
      .values({
        trackId: id,
        field: field as typeof trackFields.$inferInsert.field,
        value: entry.value,
        source: entry.source,
      })
      .run();
  }
  return id;
}

async function properties(id: number): Promise<TrackProperties> {
  const response = await app.request(`/api/tracks/${id}`);
  expect(response.status).toBe(200);
  return (await response.json()) as TrackProperties;
}

async function patch(id: number, fields: Record<string, string | null>): Promise<void> {
  const response = await app.request(`/api/tracks/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ fields }),
  });
  expect(response.status).toBe(200);
}

function fieldView(result: TrackProperties, field: string) {
  return result.fields.find((entry) => entry.field === field);
}

describe('properties and manual overrides', () => {
  it('returns every editable field with its source and the read-only file info', async () => {
    const id = insertTrack(
      'tagged.mp3',
      { tagTitle: 'Tagged Title', tagArtist: 'Tagged Artist', tagComment: 'A note' },
      {
        album: { value: 'Manual Album', source: 'manual' },
        year: { value: '1994', source: 'auto' },
      },
    );

    const result = await properties(id);

    expect(fieldView(result, 'title')).toEqual({ field: 'title', value: 'Tagged Title', source: 'tag' });
    expect(fieldView(result, 'artist')).toEqual({ field: 'artist', value: 'Tagged Artist', source: 'tag' });
    expect(fieldView(result, 'album')).toEqual({ field: 'album', value: 'Manual Album', source: 'manual' });
    expect(fieldView(result, 'year')).toEqual({ field: 'year', value: '1994', source: 'auto' });
    expect(fieldView(result, 'comment')).toEqual({ field: 'comment', value: 'A note', source: 'tag' });
    expect(fieldView(result, 'genre')).toEqual({ field: 'genre', value: '', source: 'tag' });
    expect(result.file).toMatchObject({
      path: 'tagged.mp3',
      size: 1_000_000,
      format: 'mp3',
      bitrateKbps: 320,
      sampleRate: 44_100,
      durationMs: 200_000,
      playCount: 4,
      lastPlayedAt: '2026-01-03T10:00:00.000Z',
    });
  });

  it('stores manual edits in the app, gives them precedence and updates search', async () => {
    const id = insertTrack('song.mp3', { tagTitle: 'Old Title', tagArtist: 'Old Artist' });

    await patch(id, { title: 'New Title', artist: 'New Artist' });

    const result = await properties(id);
    expect(fieldView(result, 'title')).toMatchObject({ value: 'New Title', source: 'manual' });
    expect(fieldView(result, 'artist')).toMatchObject({ value: 'New Artist', source: 'manual' });

    const search = await app.request('/api/search?q=new%20artist');
    const body = (await search.json()) as { data: Track[] };
    expect(body.data.map((track) => track.id)).toContain(id);
    expect(body.data[0]?.artist).toBe('New Artist');
  });

  it('resets fields to file tags by deleting the overrides', async () => {
    const id = insertTrack('song.mp3', { tagTitle: 'Tag Title', tagArtist: 'Tag Artist' });
    await patch(id, { title: 'Manual', artist: 'Manual Artist' });

    await patch(id, { title: null, artist: null });

    const result = await properties(id);
    expect(fieldView(result, 'title')).toMatchObject({ value: 'Tag Title', source: 'tag' });
    expect(fieldView(result, 'artist')).toMatchObject({ value: 'Tag Artist', source: 'tag' });
    expect(connection.db.select().from(trackFields).all()).toHaveLength(0);
  });

  it('bulk-edits only the fields the owner sent', async () => {
    const first = insertTrack('one.mp3', { tagAlbum: 'One Album' });
    const second = insertTrack('two.mp3', { tagAlbum: 'Two Album' });

    const response = await app.request('/api/tracks', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackIds: [first, second], fields: { album: 'Shared Album', year: '2001' } }),
    });
    expect(response.status).toBe(200);

    for (const id of [first, second]) {
      const result = await properties(id);
      expect(fieldView(result, 'album')).toMatchObject({ value: 'Shared Album', source: 'manual' });
      expect(fieldView(result, 'year')).toMatchObject({ value: '2001', source: 'manual' });
    }
  });
});

describe('lookups and AI are reviewable', () => {
  it('returns lookup proposals without persisting anything', async () => {
    const id = insertTrack('song.mp3', { tagTitle: 'Song', tagArtist: 'Known Artist' });

    const response = await app.request(`/api/tracks/${id}/lookup`, { method: 'POST' });
    expect(response.status).toBe(200);
    const proposal = (await response.json()) as {
      fields: { field: string; current: string | null; proposed: string; source: string }[];
    };

    expect(proposal.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'artist', current: 'Known Artist', proposed: 'Looked Up Artist' }),
        expect.objectContaining({ field: 'album', current: null, proposed: 'Looked Up Album' }),
        expect.objectContaining({ field: 'year', proposed: '1998', source: 'lookup' }),
      ]),
    );
    expect(connection.db.select().from(trackFields).all()).toHaveLength(0);
    expect(fieldView(await properties(id), 'album')?.value).toBe('');
  });

  it('accepts selected proposal fields with lookup provenance', async () => {
    const id = insertTrack('song.mp3', { tagTitle: 'Song' });
    const lookup = await app.request(`/api/tracks/${id}/lookup`, { method: 'POST' });
    expect(lookup.status).toBe(200);
    fetchHandler = async () => {
      throw new Error('accept must not call the provider again');
    };

    const accept = await app.request(`/api/tracks/${id}/lookup/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: ['artist', 'album'] }),
    });
    expect(accept.status).toBe(200);

    const result = await properties(id);
    expect(fieldView(result, 'artist')).toMatchObject({ value: 'Looked Up Artist', source: 'lookup' });
    expect(fieldView(result, 'album')).toMatchObject({ value: 'Looked Up Album', source: 'lookup' });
    expect(fieldView(result, 'year')).toMatchObject({ value: '', source: 'tag' });
  });

  it('rejects accepting without a fresh proposal', async () => {
    const id = insertTrack('song.mp3', { tagTitle: 'Song' });
    const response = await app.request(`/api/tracks/${id}/lookup/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: ['artist'] }),
    });
    expect(response.status).toBe(409);
  });

  it('returns per-track proposals for a bulk lookup', async () => {
    const first = insertTrack('one.mp3', { tagTitle: 'One' });
    const second = insertTrack('two.mp3', { tagTitle: 'Two' });

    const response = await app.request('/api/tracks/bulk/lookup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ trackIds: [first, second] }),
    });
    expect(response.status).toBe(200);
    const results = (await response.json()) as { trackId: number; proposal: { fields: unknown[] } }[];
    expect(results.map((result) => result.trackId)).toEqual([first, second]);
    expect(results.every((result) => result.proposal.fields.length > 0)).toBe(true);
  });

  it('responds 409 when AI is not configured and changes nothing', async () => {
    const id = insertTrack('song.mp3', { tagTitle: 'Song', tagArtist: 'Artist' });

    const response = await app.request(`/api/tracks/${id}/ai`, { method: 'POST' });
    expect(response.status).toBe(409);
    expect(fieldView(await properties(id), 'artist')?.source).toBe('tag');
  });

  it('asks AI only on demand, shows the explanation and stores nothing before acceptance', async () => {
    const id = insertTrack('song.mp3', { tagTitle: 'Song', tagArtist: 'Artist' });
    updateSettings(connection.db, {
      ai: { baseUrl: 'https://ai.test/v1', model: 'test-model', apiKey: 'sk-secret-1234' },
    });
    fetchHandler = async () => aiAnswer();

    const response = await app.request(`/api/tracks/${id}/ai`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ hint: 'live from Paris 1994' }),
    });
    expect(response.status).toBe(200);
    const proposal = (await response.json()) as {
      fields: { field: string; proposed: string; source: string }[];
      explanation: string;
    };
    expect(proposal.explanation).toContain('live recording');
    expect(proposal.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ field: 'title', proposed: 'AI Title', source: 'ai' }),
      ]),
    );
    expect(fieldView(await properties(id), 'title')?.source).toBe('tag');

    const accept = await app.request(`/api/tracks/${id}/lookup/accept`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fields: ['title', 'artist'] }),
    });
    expect(accept.status).toBe(200);
    const result = await properties(id);
    expect(fieldView(result, 'title')).toMatchObject({ value: 'AI Title', source: 'ai' });
    expect(fieldView(result, 'artist')).toMatchObject({ value: 'AI Artist', source: 'ai' });
  });

  it('leaves values untouched when a provider or the AI service fails', async () => {
    const id = insertTrack('song.mp3', { tagTitle: 'Song', tagArtist: 'Artist' });
    fetchHandler = async () => {
      throw new Error('network down');
    };

    const lookup = await app.request(`/api/tracks/${id}/lookup`, { method: 'POST' });
    expect(lookup.status).toBe(503);

    updateSettings(connection.db, {
      ai: { baseUrl: 'https://ai.test/v1', model: 'test-model', apiKey: 'sk-secret-1234' },
    });
    const ai = await app.request(`/api/tracks/${id}/ai`, { method: 'POST' });
    expect(ai.status).toBe(503);

    const result = await properties(id);
    expect(fieldView(result, 'title')).toMatchObject({ value: 'Song', source: 'tag' });
    expect(connection.db.select().from(trackFields).all()).toHaveLength(0);
  });
});

describe('automatic lookup', () => {
  it('fills only empty fields and marks them auto, leaving tags and title alone', async () => {
    const id = insertTrack('song.mp3', { tagTitle: 'Known Title', tagAlbum: 'Tag Album' });

    await autoLookupTrack(connection.db, id, {
      fetchImpl: ((input: string | URL | Request, init?: RequestInit) =>
        fetchHandler(String(input), init ?? {})) as typeof fetch,
      musicBrainzBaseUrl: 'https://mb.test/ws/2',
    });

    const result = await properties(id);
    expect(fieldView(result, 'artist')).toMatchObject({ value: 'Looked Up Artist', source: 'auto' });
    expect(fieldView(result, 'title')).toMatchObject({ value: 'Known Title', source: 'tag' });
    expect(fieldView(result, 'album')).toMatchObject({ value: 'Tag Album', source: 'tag' });
  });

  it('does nothing when auto lookup is off or both title and artist tags exist', async () => {
    let calls = 0;
    fetchHandler = async () => {
      calls++;
      return musicBrainzAnswer();
    };
    const deps = {
      fetchImpl: ((input: string | URL | Request, init?: RequestInit) =>
        fetchHandler(String(input), init ?? {})) as typeof fetch,
      musicBrainzBaseUrl: 'https://mb.test/ws/2',
    };

    const tagged = insertTrack('tagged.mp3', { tagTitle: 'Title', tagArtist: 'Artist' });
    await autoLookupTrack(connection.db, tagged, deps);
    expect(calls).toBe(0);

    const disabled = insertTrack('disabled.mp3', { tagTitle: 'Title' });
    updateSettings(connection.db, { autoLookupEnabled: false });
    await autoLookupTrack(connection.db, disabled, deps);
    expect(calls).toBe(0);
    expect(connection.db.select().from(trackFields).all()).toHaveLength(0);
  });

  it('runs after an upload indexes an untagged file', async () => {
    fetchHandler = async () => musicBrainzAnswer();
    const boundary = '----undertone-us7';
    const audio = readFileSync(path.join(FIXTURES_DIR, 'untagged.mp3'));
    const body = Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="destination"\r\n\r\n\r\n`),
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="paths"\r\n\r\n["Upload.mp3"]\r\n`),
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="files"; filename="Upload.mp3"\r\n` +
          'Content-Type: application/octet-stream\r\n\r\n',
      ),
      audio,
      Buffer.from(`\r\n--${boundary}--\r\n`),
    ]);

    const response = await app.request('/api/files/upload', {
      method: 'POST',
      headers: { 'Content-Type': `multipart/form-data; boundary=${boundary}` },
      body,
    });
    expect(response.status).toBe(200);

    const list = await app.request('/api/tracks?q=Upload&pageSize=10');
    const tracksBody = (await list.json()) as { data: Track[] };
    const uploaded = tracksBody.data.find((track) => track.name === 'Upload.mp3');
    expect(uploaded).toBeDefined();
    const result = await properties(uploaded?.id as number);
    expect(fieldView(result, 'artist')).toMatchObject({ value: 'Looked Up Artist', source: 'auto' });
  });
});

describe('settings and secrets', () => {
  it('masks the AI key and provider credentials in every response', async () => {
    const patched = await app.request('/api/settings', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ai: { baseUrl: 'https://ai.test/v1', model: 'test-model', apiKey: 'sk-super-secret-9876' },
        providers: [{ providerId: 'musicbrainz', credentials: 'provider-secret-4321' }],
      }),
    });
    expect(patched.status).toBe(200);
    const text = await patched.text();
    expect(text).not.toContain('sk-super-secret-9876');
    expect(text).not.toContain('provider-secret-4321');
    const settings = JSON.parse(text) as Settings;
    expect(settings.ai).toMatchObject({ hasApiKey: true, apiKeyHint: '9876', model: 'test-model' });
    expect(settings.providers[0]).toMatchObject({
      providerId: 'musicbrainz',
      hasSecret: true,
      secretHint: '4321',
    });
  });

  it('tests the provider and AI connections without exposing secrets', async () => {
    fetchHandler = async (url) =>
      url.includes('/chat/completions')
        ? new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }))
        : musicBrainzAnswer();

    const provider = await app.request('/api/settings/providers/musicbrainz/test', { method: 'POST' });
    expect(provider.status).toBe(200);
    expect(await provider.json()).toMatchObject({ ok: true });

    const unknown = await app.request('/api/settings/providers/unknown/test', { method: 'POST' });
    expect(unknown.status).toBe(404);

    updateSettings(connection.db, {
      ai: { baseUrl: 'https://ai.test/v1', model: 'test-model', apiKey: 'sk-secret' },
    });
    const ai = await app.request('/api/settings/ai/test', { method: 'POST' });
    expect(ai.status).toBe(200);
    expect(await ai.json()).toMatchObject({ ok: true });
  });
});
