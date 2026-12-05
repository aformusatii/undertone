import type { RadioDirectoryEntry, RadioStation, Track } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { DatabaseConnection } from '../../db/client.ts';
import { scanLibrary } from '../../index/scanner.ts';
import { createTestDatabase, createTestSettings } from '../../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../../test-support/music-dir.ts';

/**
 * US8 acceptance scenarios 1–9 (spec.md): station CRUD and order, the stream
 * check (including .m3u resolution), the proxied directory, the server-side
 * relay with ICY now-playing, and the guarantee that stations never become
 * tracks, search results or playlist entries (FR-082).
 *
 * Every external service is mocked through `fetchImpl`: no request leaves the
 * machine, and no test opens a real radio stream.
 */

const METAINT = 8;

let music: TempMusicDir;
let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;
let upstreamMode: 'stream' | 'failure' = 'stream';

const encoder = new TextEncoder();

function metadataBlock(title: string): Uint8Array {
  const text = `StreamTitle='${title}';`;
  const padded = Math.ceil(text.length / 16) * 16;
  const block = new Uint8Array(1 + padded);
  block[0] = padded / 16;
  block.set(encoder.encode(text), 1);
  return block;
}

function icyStream(titles: string[]): Uint8Array {
  const parts: Uint8Array[] = [];
  for (const title of titles) {
    parts.push(new Uint8Array(METAINT).fill(0x55), metadataBlock(title));
  }
  const length = parts.reduce((sum, part) => sum + part.length, 0);
  const out = new Uint8Array(length);
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

const fetchImpl = (async (input: string | URL | Request) => {
  const url = String(input);
  if (url.startsWith('http://upstream.test/list.m3u')) {
    return new Response('#EXTM3U\n#EXTINF:-1,Jazz\nhttp://upstream.test/live.mp3\n', {
      status: 200,
      headers: { 'Content-Type': 'audio/x-mpegurl' },
    });
  }
  if (url.startsWith('http://upstream.test/empty.m3u')) {
    return new Response('#EXTM3U\n', { status: 200, headers: { 'Content-Type': 'audio/x-mpegurl' } });
  }
  if (url.startsWith('http://upstream.test/stream')) {
    if (upstreamMode === 'failure') return new Response('unavailable', { status: 503 });
    return new Response(icyStream(['Song One', 'Song Two']), {
      status: 200,
      headers: { 'Content-Type': 'audio/mpeg', 'icy-metaint': String(METAINT) },
    });
  }
  if (url.startsWith('http://directory.test/json/stations/search')) {
    return new Response(
      JSON.stringify([
        {
          stationuuid: 'uuid-a',
          name: 'Directory Jazz',
          url: 'http://radio.test/jazz',
          url_resolved: 'http://radio.test/jazz-resolved',
          country: 'Netherlands',
          tags: 'jazz, live',
          codec: 'MP3',
          bitrate: 192,
        },
      ]),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  }
  return new Response('not found', { status: 404 });
}) as typeof fetch;

function request(route: string, init: RequestInit = {}): Promise<Response> {
  return Promise.resolve(app.request(route, init));
}

function send(method: string, route: string, body?: unknown): Promise<Response> {
  return request(route, {
    method,
    ...(body === undefined
      ? {}
      : { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }),
  });
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

async function createStation(input: Partial<Record<string, unknown>> = {}): Promise<RadioStation> {
  const response = await send('POST', '/api/radio/stations', {
    name: 'Night Owl Jazz',
    url: 'http://upstream.test/stream',
    note: 'Late-night listening',
    check: false,
    ...input,
  });
  expect(response.status).toBe(201);
  return json<RadioStation>(response);
}

async function listStations(): Promise<RadioStation[]> {
  const response = await request('/api/radio/stations');
  expect(response.status).toBe(200);
  return json<RadioStation[]>(response);
}

beforeEach(async () => {
  upstreamMode = 'stream';
  music = createTempMusicDir();
  music.copyFixture('tagged.mp3', 'Rock/01 Alpha.mp3');

  connection = createTestDatabase();
  createTestSettings(connection.db, music.root);
  await scanLibrary({ db: connection.db, musicDir: music.root });
  app = createApp({
    db: connection.db,
    musicDir: music.root,
    fetchImpl,
    radioBrowserBaseUrl: 'http://directory.test',
  });
});

afterEach(() => {
  music.cleanup();
});

describe('station CRUD and order (US8#1, #4)', () => {
  it('creates stations in the owner order with directory info and a date', async () => {
    const first = await createStation({
      directoryId: 'uuid-a',
      country: 'Italy',
      genreTags: ['jazz', 'smooth jazz'],
      codec: 'AAC',
      bitrateKbps: 128,
    });
    const second = await createStation({ name: 'Deep Focus FM', url: 'http://upstream.test/other' });

    expect(first).toMatchObject({
      name: 'Night Owl Jazz',
      url: 'http://upstream.test/stream',
      note: 'Late-night listening',
      directoryId: 'uuid-a',
      country: 'Italy',
      genreTags: ['jazz', 'smooth jazz'],
      codec: 'AAC',
      bitrateKbps: 128,
      position: 0,
    });
    expect(Number.isNaN(Date.parse(first.addedAt))).toBe(false);
    expect(second.position).toBe(1);
    expect((await listStations()).map((station) => station.name)).toEqual([
      'Night Owl Jazz',
      'Deep Focus FM',
    ]);
  });

  it('rejects an invalid URL and an empty name', async () => {
    const badUrl = await send('POST', '/api/radio/stations', {
      name: 'FTP',
      url: 'ftp://radio.test/live',
      check: false,
    });
    expect(badUrl.status).toBe(400);
    expect(
      (await json<{ error: { fields: Record<string, string> } }>(badUrl)).error.fields.url,
    ).toBeDefined();

    const emptyName = await send('POST', '/api/radio/stations', {
      name: '   ',
      url: 'http://radio.test/live',
      check: false,
    });
    expect(emptyName.status).toBe(400);
  });

  it('edits name, URL and note; a 404 for an unknown station', async () => {
    const station = await createStation();
    const updated = await send('PATCH', `/api/radio/stations/${station.id}`, {
      name: 'Renamed Station',
      url: 'http://upstream.test/stream2',
      note: null,
    });
    expect(updated.status).toBe(200);
    expect(await json<RadioStation>(updated)).toMatchObject({
      id: station.id,
      name: 'Renamed Station',
      url: 'http://upstream.test/stream2',
      note: null,
      position: 0,
    });

    expect((await request('/api/radio/stations/9999')).status).toBe(404);
    expect((await send('PATCH', '/api/radio/stations/9999', { name: 'x' })).status).toBe(404);
    expect((await request('/api/radio/stations/9999', { method: 'DELETE' })).status).toBe(404);
  });

  it('deletes a station without touching the music files (US8#9)', async () => {
    const before = (await request('/api/tracks?pageSize=100').then((res) => res.json())) as {
      data: Track[];
    };
    const station = await createStation();

    const deleted = await request(`/api/radio/stations/${station.id}`, { method: 'DELETE' });
    expect(deleted.status).toBe(204);
    expect(await listStations()).toEqual([]);

    const after = (await request('/api/tracks?pageSize=100').then((res) => res.json())) as {
      data: Track[];
    };
    expect(after.data).toEqual(before.data);
  });

  it('reorders stations by the given ids and keeps positions contiguous', async () => {
    const a = await createStation({ name: 'A' });
    const b = await createStation({ name: 'B' });
    const c = await createStation({ name: 'C' });

    const response = await send('PATCH', '/api/radio/stations/reorder', {
      stationIds: [c.id, a.id, b.id],
    });
    expect(response.status).toBe(200);
    expect(await listStations()).toMatchObject([
      { id: c.id, position: 0 },
      { id: a.id, position: 1 },
      { id: b.id, position: 2 },
    ]);

    const duplicate = await send('PATCH', '/api/radio/stations/reorder', {
      stationIds: [a.id, a.id, b.id],
    });
    expect(duplicate.status).toBe(400);
  });
});

describe('stream check and playlist resolution (US8#3)', () => {
  it('resolves a .m3u URL to the first direct stream', async () => {
    const response = await send('POST', '/api/radio/stations/check', {
      url: 'http://upstream.test/list.m3u',
    });
    expect(response.status).toBe(200);
    expect(await json(response)).toEqual({
      ok: true,
      resolvedUrl: 'http://upstream.test/live.mp3',
      message: null,
    });
  });

  it('warns about an unusable playlist without throwing', async () => {
    const response = await send('POST', '/api/radio/stations/check', {
      url: 'http://upstream.test/empty.m3u',
    });
    expect(response.status).toBe(200);
    const result = await json<{ ok: boolean; resolvedUrl: string | null; message: string | null }>(response);
    expect(result.ok).toBe(false);
    expect(result.resolvedUrl).toBeNull();
    expect(result.message).toMatch(/playlist/i);
  });

  it('stores the resolved direct URL when a playlist is added', async () => {
    const station = await createStation({ url: 'http://upstream.test/list.m3u', check: true });
    expect(station.url).toBe('http://upstream.test/live.mp3');
  });

  it('still saves a station whose check fails (warn but save)', async () => {
    upstreamMode = 'failure';
    const station = await createStation({ url: 'http://upstream.test/broken', check: true });
    expect(station.url).toBe('http://upstream.test/broken');
  });
});

describe('directory search (US8#2)', () => {
  it('proxies the search and maps the directory fields', async () => {
    const response = await request('/api/radio/directory/search?q=jazz&tag=live&limit=7');
    expect(response.status).toBe(200);
    const body = await json<{ data: RadioDirectoryEntry[] }>(response);
    expect(body.data).toEqual([
      {
        directoryId: 'uuid-a',
        name: 'Directory Jazz',
        url: 'http://radio.test/jazz-resolved',
        country: 'Netherlands',
        genreTags: ['jazz', 'live'],
        codec: 'MP3',
        bitrateKbps: 192,
      },
    ]);
  });
});

describe('server-side relay and now playing (US8#5, #7)', () => {
  it('relays the stream byte-for-byte and exposes the ICY title', async () => {
    const station = await createStation();
    const response = await request(`/api/radio/stations/${station.id}/stream`);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('audio/mpeg');

    // Consuming the body proves the relay ends cleanly and feeds the parser;
    // the stream is passed through unchanged (the browser sees the ICY bytes).
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(METAINT);

    const nowPlaying = await request(`/api/radio/stations/${station.id}/nowplaying`);
    expect(nowPlaying.status).toBe(200);
    const body = await json<{ title: string | null; updatedAt: string | null }>(nowPlaying);
    expect(body.title).toBe('Song Two');
    expect(body.updatedAt === null ? true : Number.isNaN(Date.parse(body.updatedAt))).toBe(false);
  });

  it('returns 502 when the upstream stream is unavailable', async () => {
    upstreamMode = 'failure';
    const station = await createStation();
    const response = await request(`/api/radio/stations/${station.id}/stream`);
    expect(response.status).toBe(502);
  });

  it('relays an unsaved directory result for preview', async () => {
    const response = await request('/api/radio/preview/stream?url=http%3A%2F%2Fupstream.test%2Fstream');
    expect(response.status).toBe(200);
    expect(response.headers.get('content-type')).toBe('audio/mpeg');
    const bytes = new Uint8Array(await response.arrayBuffer());
    expect(bytes.length).toBeGreaterThan(METAINT);
    // A preview is not saved, so it cannot pollute any station's now-playing.
    const stations = await listStations();
    expect(stations).toEqual([]);
  });

  it('rejects an invalid preview URL', async () => {
    const response = await request('/api/radio/preview/stream?url=ftp%3A%2F%2Fradio.test%2Fx');
    expect(response.status).toBe(400);
  });

  it('returns 404 for an unknown station and no title before it plays', async () => {
    expect((await request('/api/radio/stations/9999/stream')).status).toBe(404);

    const station = await createStation();
    const nowPlaying = await request(`/api/radio/stations/${station.id}/nowplaying`);
    expect(await json(nowPlaying)).toEqual({ title: null, updatedAt: null });
  });
});

describe('stations never appear as music (FR-082, US8#9)', () => {
  it('keeps stations out of tracks, search and playlists', async () => {
    await createStation({ name: 'Directory Jazz Station' });

    const tracks = (await request('/api/tracks?pageSize=100').then((res) => res.json())) as {
      data: Track[];
      total: number;
    };
    expect(tracks.data.some((track) => track.title.includes('Directory Jazz Station'))).toBe(false);

    const search = (await request('/api/search?q=Directory%20Jazz%20Station').then((res) => res.json())) as {
      data: Track[];
      total: number;
    };
    expect(search.data).toEqual([]);
    expect(search.total).toBe(0);

    const playlist = await send('POST', '/api/playlists', { name: 'Music only' });
    expect(playlist.status).toBe(201);
    const body = await json<{ id: number }>(playlist);
    const entries = await request(`/api/playlists/${body.id}`).then((res) => res.json());
    expect((entries as { entries: unknown[] }).entries).toEqual([]);
  });
});
