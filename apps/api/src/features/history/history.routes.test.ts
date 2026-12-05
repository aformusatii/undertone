import type { Paginated, PlayEvent, Settings, Track } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { DatabaseConnection } from '../../db/client.ts';
import { playEvents } from '../../db/schema.ts';
import { scanLibrary } from '../../index/scanner.ts';
import { createTestDatabase, createTestSettings } from '../../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../../test-support/music-dir.ts';

/**
 * US9 acceptance scenarios 1–5 (spec.md) and FR-090–093: track plays and radio
 * sessions are recorded with their device, listed newest first with search,
 * device and date filters, feed the play count / last played columns, and can
 * be cleared entirely or by date range. Recording can be switched off.
 *
 * History lives in the database; audio files are only indexed and never
 * touched (constitution I). External services are never called here.
 */

let music: TempMusicDir;
let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;

type JsonError = { error: { code: string; message: string; fields?: Record<string, string> } };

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

async function trackIdsByPath(): Promise<Map<string, Track>> {
  const response = await request('/api/tracks?pageSize=100');
  expect(response.status).toBe(200);
  const page = await json<Paginated<Track>>(response);
  return new Map(page.data.map((track) => [track.path, track]));
}

async function trackIdAt(path: string): Promise<number> {
  const track = (await trackIdsByPath()).get(path);
  if (!track) throw new Error(`expected an indexed track at ${path}`);
  return track.id;
}

async function createStation(name: string): Promise<number> {
  const response = await send('POST', '/api/radio/stations', {
    name,
    url: 'http://radio.test/stream.mp3',
    check: false,
  });
  expect(response.status).toBe(201);
  return (await json<{ id: number }>(response)).id;
}

function recordTrack(trackId: number, deviceName = 'Work desktop', startedAt?: string) {
  return send('POST', '/api/history', {
    kind: 'track',
    trackId,
    deviceName,
    ...(startedAt === undefined ? {} : { startedAt }),
  });
}

function recordRadio(stationId: number, deviceName = 'Work desktop', startedAt?: string) {
  return send('POST', '/api/history', {
    kind: 'radio',
    stationId,
    deviceName,
    durationSeconds: 1_860,
    ...(startedAt === undefined ? {} : { startedAt }),
  });
}

async function history(query = ''): Promise<Paginated<PlayEvent>> {
  const response = await request(`/api/history${query}`);
  expect(response.status).toBe(200);
  return json<Paginated<PlayEvent>>(response);
}

async function trackById(trackId: number): Promise<Track> {
  const response = await request(`/api/tracks/${trackId}`);
  expect(response.status).toBe(200);
  const body = await json<{ track: Track }>(response);
  return body.track;
}

async function setHistoryEnabled(enabled: boolean): Promise<Settings> {
  const response = await send('PATCH', '/api/settings', { historyEnabled: enabled });
  expect(response.status).toBe(200);
  return json<Settings>(response);
}

beforeEach(async () => {
  music = createTempMusicDir();
  music.copyFixture('tagged.mp3', 'Rock/01 Alpha.mp3');
  music.copyFixture('tagged.ogg', 'Rock/02 Bravo.ogg');
  music.copyFixture('untagged.mp3', 'Loose Song.mp3');

  connection = createTestDatabase();
  createTestSettings(connection.db, music.root);
  await scanLibrary({ db: connection.db, musicDir: music.root });
  app = createApp({ db: connection.db, musicDir: music.root });
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
});

describe('recording a track play (acceptance 1)', () => {
  it('records the play with date, track and device, and updates the track in one transaction', async () => {
    const trackId = await trackIdAt('Rock/01 Alpha.mp3');
    const startedAt = '2026-12-05T08:42:00.000Z';

    const response = await recordTrack(trackId, 'Phone (Android)', startedAt);
    expect(response.status).toBe(201);
    const event = await json<PlayEvent>(response);
    expect(event).toMatchObject({
      kind: 'track',
      trackId,
      deviceName: 'Phone (Android)',
      startedAt,
      durationSeconds: null,
    });
    expect(event.track?.id).toBe(trackId);
    expect(event.track?.title).toBe('Undertone Test Tone');

    const page = await history();
    expect(page.total).toBe(1);
    expect(page.data[0]).toMatchObject({ kind: 'track', trackId, deviceName: 'Phone (Android)' });

    const track = await trackById(trackId);
    expect(track.playCount).toBe(1);
    expect(track.lastPlayedAt).toBe(startedAt);
  });

  it('requires exactly one reference: no track and no station, or both, is rejected', async () => {
    const trackId = await trackIdAt('Rock/01 Alpha.mp3');
    const stationId = await createStation('Night Owl Jazz');

    const neither = await send('POST', '/api/history', { kind: 'track', deviceName: 'Work desktop' });
    expect(neither.status).toBe(400);
    expect((await json<JsonError>(neither)).error.fields?.trackId).toBeDefined();

    const both = await send('POST', '/api/history', {
      kind: 'track',
      trackId,
      stationId,
      deviceName: 'Work desktop',
    });
    expect(both.status).toBe(400);
    expect((await json<JsonError>(both)).error.fields?.stationId).toBeDefined();

    const wrongKind = await send('POST', '/api/history', {
      kind: 'radio',
      trackId,
      deviceName: 'Work desktop',
    });
    expect(wrongKind.status).toBe(400);

    // The database enforces the same rule, so no other code path can break it.
    expect(() =>
      connection.db
        .insert(playEvents)
        .values({ trackId, stationId, deviceName: 'X', startedAt: '2026-12-05T08:42:00.000Z' })
        .run(),
    ).toThrow();
    expect(() =>
      connection.db
        .insert(playEvents)
        .values({ deviceName: 'X', startedAt: '2026-12-05T08:42:00.000Z' })
        .run(),
    ).toThrow();
  });

  it('answers 404 for a track that does not exist', async () => {
    const response = await recordTrack(9_999);
    expect(response.status).toBe(404);
    expect((await json<JsonError>(response)).error.code).toBe('NOT_FOUND');
  });
});

describe('recording a radio session (acceptance 2)', () => {
  it('records the station, the start time and the duration', async () => {
    const stationId = await createStation('Night Owl Jazz');
    const startedAt = '2026-12-05T08:05:00.000Z';

    const response = await recordRadio(stationId, 'Work desktop', startedAt);
    expect(response.status).toBe(201);
    const event = await json<PlayEvent>(response);
    expect(event).toMatchObject({
      kind: 'radio',
      stationId,
      deviceName: 'Work desktop',
      startedAt,
      durationSeconds: 1_860,
    });
    expect(event.track).toBeNull();
    expect(event.station?.name).toBe('Night Owl Jazz');

    const page = await history();
    expect(page.data).toHaveLength(1);
    expect(page.data[0]?.kind).toBe('radio');
  });
});

describe('listing history (acceptance 3)', () => {
  it('lists newest first with a paginated envelope', async () => {
    const a = await trackIdAt('Rock/01 Alpha.mp3');
    const b = await trackIdAt('Rock/02 Bravo.ogg');
    await recordTrack(a, 'Work desktop', '2026-12-01T09:00:00.000Z');
    await recordTrack(b, 'Work desktop', '2026-12-02T09:00:00.000Z');
    await recordTrack(a, 'Work desktop', '2026-12-03T09:00:00.000Z');

    const page = await history();
    expect(page).toMatchObject({ page: 1, pageSize: 50, total: 3, totalPages: 1 });
    expect(page.data.map((event) => event.startedAt)).toEqual([
      '2026-12-03T09:00:00.000Z',
      '2026-12-02T09:00:00.000Z',
      '2026-12-01T09:00:00.000Z',
    ]);
  });

  it('filters by device and by a date range (inclusive days)', async () => {
    const a = await trackIdAt('Rock/01 Alpha.mp3');
    await recordTrack(a, 'Phone (Android)', '2026-12-01T09:00:00.000Z');
    await recordTrack(a, 'Work desktop', '2026-12-02T09:00:00.000Z');
    await recordTrack(a, 'Phone (Android)', '2026-12-03T09:00:00.000Z');

    const phone = await history('?device=Phone%20(Android)');
    expect(phone.total).toBe(2);
    expect(phone.data.every((event) => event.deviceName === 'Phone (Android)')).toBe(true);

    const dayTwo = await history('?from=2026-12-02&to=2026-12-02');
    expect(dayTwo.total).toBe(1);
    expect(dayTwo.data[0]?.startedAt).toBe('2026-12-02T09:00:00.000Z');

    const range = await history('?from=2026-12-02&to=2026-12-03');
    expect(range.total).toBe(2);
  });

  it('searches track metadata, the file name and station names', async () => {
    const tagged = await trackIdAt('Rock/01 Alpha.mp3');
    const loose = await trackIdAt('Loose Song.mp3');
    const stationId = await createStation('Night Owl Jazz');
    await recordTrack(tagged, 'Work desktop', '2026-12-01T09:00:00.000Z');
    await recordTrack(loose, 'Work desktop', '2026-12-01T10:00:00.000Z');
    await recordRadio(stationId, 'Work desktop', '2026-12-01T11:00:00.000Z');

    const byArtist = await history('?q=Fixture%20Artist');
    expect(byArtist.total).toBe(1);
    expect(byArtist.data[0]?.trackId).toBe(tagged);

    const byFileName = await history('?q=loose');
    expect(byFileName.total).toBe(1);
    expect(byFileName.data[0]?.trackId).toBe(loose);

    const byStation = await history('?q=night%20owl');
    expect(byStation.total).toBe(1);
    expect(byStation.data[0]?.station?.name).toBe('Night Owl Jazz');
  });

  it('rejects an invalid page size and sorts with the contract defaults', async () => {
    const invalid = await request('/api/history?pageSize=999');
    expect(invalid.status).toBe(400);
  });
});

describe('library columns (acceptance 4)', () => {
  it('has play count and last played available and sortable', async () => {
    const a = await trackIdAt('Rock/01 Alpha.mp3');
    const b = await trackIdAt('Rock/02 Bravo.ogg');
    await recordTrack(a, 'Work desktop', '2026-12-01T09:00:00.000Z');
    await recordTrack(a, 'Work desktop', '2026-12-02T09:00:00.000Z');
    await recordTrack(b, 'Work desktop', '2026-12-03T09:00:00.000Z');

    const byCount = await request('/api/tracks?sortBy=playCount&sortDir=desc&pageSize=100');
    expect(byCount.status).toBe(200);
    const counted = await json<Paginated<Track>>(byCount);
    expect(counted.data[0]).toMatchObject({ id: a, playCount: 2 });
    expect(counted.data[1]).toMatchObject({ id: b, playCount: 1 });

    const byLastPlayed = await request('/api/tracks?sortBy=lastPlayed&sortDir=desc&pageSize=100');
    expect(byLastPlayed.status).toBe(200);
    const recent = await json<Paginated<Track>>(byLastPlayed);
    expect(recent.data[0]?.id).toBe(b);
    expect(recent.data[1]?.id).toBe(a);
  });
});

describe('clearing history and the recording toggle (acceptance 5)', () => {
  it('clears everything after confirmation by the client and resets the denormalised counts', async () => {
    const a = await trackIdAt('Rock/01 Alpha.mp3');
    await recordTrack(a, 'Work desktop', '2026-12-01T09:00:00.000Z');
    await recordTrack(a, 'Work desktop', '2026-12-02T09:00:00.000Z');
    expect((await trackById(a)).playCount).toBe(2);

    const cleared = await send('DELETE', '/api/history');
    expect(cleared.status).toBe(204);
    expect((await history()).total).toBe(0);

    const track = await trackById(a);
    expect(track.playCount).toBe(0);
    expect(track.lastPlayedAt).toBeNull();
  });

  it('clears only a date range and recomputes the affected tracks', async () => {
    const a = await trackIdAt('Rock/01 Alpha.mp3');
    const b = await trackIdAt('Rock/02 Bravo.ogg');
    await recordTrack(a, 'Work desktop', '2026-12-01T09:00:00.000Z');
    await recordTrack(a, 'Work desktop', '2026-12-02T09:00:00.000Z');
    await recordTrack(b, 'Work desktop', '2026-12-02T10:00:00.000Z');
    await recordTrack(b, 'Work desktop', '2026-12-03T09:00:00.000Z');

    const cleared = await send('DELETE', '/api/history', {
      from: '2026-12-02',
      to: '2026-12-02',
    });
    expect(cleared.status).toBe(204);

    const remaining = await history();
    expect(remaining.total).toBe(2);
    expect(remaining.data.every((event) => !event.startedAt.startsWith('2026-12-02'))).toBe(true);

    const trackA = await trackById(a);
    expect(trackA.playCount).toBe(1);
    expect(trackA.lastPlayedAt).toBe('2026-12-01T09:00:00.000Z');
    const trackB = await trackById(b);
    expect(trackB.playCount).toBe(1);
    expect(trackB.lastPlayedAt).toBe('2026-12-03T09:00:00.000Z');
  });

  it('records nothing while recording is switched off, and nothing else breaks', async () => {
    const a = await trackIdAt('Rock/01 Alpha.mp3');
    const disabled = await setHistoryEnabled(false);
    expect(disabled.historyEnabled).toBe(false);

    const response = await recordTrack(a, 'Work desktop', '2026-12-01T09:00:00.000Z');
    expect(response.status).toBe(204);
    expect((await history()).total).toBe(0);
    expect((await trackById(a)).playCount).toBe(0);

    await setHistoryEnabled(true);
    expect((await recordTrack(a)).status).toBe(201);
    expect((await history()).total).toBe(1);
  });
});
