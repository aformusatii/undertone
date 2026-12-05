import { existsSync } from 'node:fs';
import type { Playlist, PlaylistSummary, Track } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { DatabaseConnection } from '../../db/client.ts';
import { scanLibrary } from '../../index/scanner.ts';
import { createTestDatabase, createTestSettings } from '../../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../../test-support/music-dir.ts';

/**
 * US6 acceptance scenarios 1–8 (spec.md): playlists built from files,
 * selections and folders, managed from the API. `GET /api/files` is used to
 * prove that a playlist never deletes or modifies the owner's files.
 *
 * Playlists live in the database; the music keeps living on disk. The folder
 * fixture is real (constitution I) and the tests never mock the file system.
 */

let music: TempMusicDir;
let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;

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

async function createPlaylist(name: string): Promise<Playlist> {
  const response = await send('POST', '/api/playlists', { name });
  expect(response.status).toBe(201);
  return json<Playlist>(response);
}

async function addTracks(playlistId: number, trackIds: number[], duplicate = 'add'): Promise<Playlist> {
  const response = await send('POST', `/api/playlists/${playlistId}/entries?duplicate=${duplicate}`, {
    trackIds,
  });
  expect(response.status).toBe(200);
  return json<Playlist>(response);
}

async function getPlaylist(playlistId: number): Promise<Playlist> {
  const response = await request(`/api/playlists/${playlistId}`);
  expect(response.status).toBe(200);
  return json<Playlist>(response);
}

/** All indexed tracks, keyed by their relative path (indexing is not under test here). */
async function tracksByPath(): Promise<Map<string, Track>> {
  const response = await request('/api/tracks?pageSize=100');
  expect(response.status).toBe(200);
  const page = await json<{ data: Track[] }>(response);
  return new Map(page.data.map((track) => [track.path, track]));
}

async function ids(...paths: string[]): Promise<number[]> {
  const byPath = await tracksByPath();
  return paths.map((path) => {
    const track = byPath.get(path);
    if (!track) throw new Error(`expected an indexed track at ${path}`);
    return track.id;
  });
}

beforeEach(async () => {
  music = createTempMusicDir();
  music.copyFixture('tagged.mp3', 'Rock/1990s/01 Alpha.mp3');
  music.copyFixture('tagged.ogg', 'Rock/1990s/02 Bravo.ogg');
  music.copyFixture('tagged.flac', 'Rock/1990s/03 Charlie.flac');
  music.copyFixture('tagged.opus', 'Rock/1990s/Bonus/04 Delta.opus');
  music.copyFixture('tagged.wav', 'Jazz/Late.wav');
  music.writeFile('Rock/1990s/notes.txt', 'not audio');

  connection = createTestDatabase();
  createTestSettings(connection.db, music.root);
  await scanLibrary({ db: connection.db, musicDir: music.root });
  app = createApp({ db: connection.db, musicDir: music.root });
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
});

describe('playlist CRUD', () => {
  it('creates, lists and reads a playlist with derived count and duration', async () => {
    const created = await createPlaylist('  Road trip  ');
    expect(created).toMatchObject({ name: 'Road trip', trackCount: 0, totalDurationMs: 0, entries: [] });
    expect(created.createdAt).toBe(created.updatedAt);

    const list = await json<PlaylistSummary[]>(await request('/api/playlists'));
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: created.id, name: 'Road trip', trackCount: 0 });

    expect(await getPlaylist(created.id)).toMatchObject({ id: created.id, name: 'Road trip' });
  });

  it('rejects an invalid name and a duplicate name (409)', async () => {
    const blank = await send('POST', '/api/playlists', { name: '   ' });
    expect(blank.status).toBe(400);
    expect(
      (await json<{ error: { fields: Record<string, string> } }>(blank)).error.fields.name,
    ).toBeDefined();

    await createPlaylist('Road trip');
    const duplicate = await send('POST', '/api/playlists', { name: 'Road trip' });
    expect(duplicate.status).toBe(409);
    expect((await json<{ error: { code: string } }>(duplicate)).error.code).toBe('CONFLICT');

    await createPlaylist('Other list');
    const list = await json<PlaylistSummary[]>(await request('/api/playlists'));
    const roadTrip = list.find((playlist) => playlist.name === 'Road trip');
    if (!roadTrip) throw new Error('expected the Road trip playlist');
    const rename = await send('PATCH', `/api/playlists/${roadTrip.id}`, { name: 'Other list' });
    expect(rename.status).toBe(409);
  });

  it('renames, duplicates with a unique copy name, and lists by name', async () => {
    const original = await createPlaylist('Road trip');
    const renamed = await send('PATCH', `/api/playlists/${original.id}`, { name: 'Night drive' });
    expect(renamed.status).toBe(200);

    const copy = await send('POST', `/api/playlists/${original.id}/duplicate`);
    expect(copy.status).toBe(201);
    expect((await json<Playlist>(copy)).name).toBe('Night drive (copy)');

    const secondCopy = await send('POST', `/api/playlists/${original.id}/duplicate`);
    expect(secondCopy.status).toBe(201);
    expect((await json<Playlist>(secondCopy)).name).toBe('Night drive (copy 2)');

    await createPlaylist('Alpha list');
    const list = await json<PlaylistSummary[]>(await request('/api/playlists'));
    expect(list.map((playlist) => playlist.name)).toEqual([
      'Alpha list',
      'Night drive',
      'Night drive (copy 2)',
      'Night drive (copy)',
    ]);
  });

  it('deletes a playlist without touching the files, and 404s afterwards', async () => {
    const [alpha, bravo] = await ids('Rock/1990s/01 Alpha.mp3', 'Rock/1990s/02 Bravo.ogg');
    const playlist = await createPlaylist('Temporary');
    await addTracks(playlist.id, [alpha as number, bravo as number]);

    const deleted = await send('DELETE', `/api/playlists/${playlist.id}`);
    expect(deleted.status).toBe(204);

    expect(existsSync(music.resolve('Rock/1990s/01 Alpha.mp3'))).toBe(true);
    expect(existsSync(music.resolve('Rock/1990s/02 Bravo.ogg'))).toBe(true);
    expect((await request(`/api/playlists/${playlist.id}`)).status).toBe(404);
    expect((await request('/api/playlists')).status).toBe(200);
  });

  it('returns 404 for an unknown playlist and unknown tracks', async () => {
    expect((await request('/api/playlists/999')).status).toBe(404);

    const playlist = await createPlaylist('Road trip');
    const missing = await send('POST', `/api/playlists/${playlist.id}/entries`, { trackIds: [999] });
    expect(missing.status).toBe(404);
  });
});

describe('playlist entries', () => {
  it('adds tracks at the end and asks about duplicates: add them or skip them', async () => {
    const [alpha, bravo, charlie] = await ids(
      'Rock/1990s/01 Alpha.mp3',
      'Rock/1990s/02 Bravo.ogg',
      'Rock/1990s/03 Charlie.flac',
    );
    const playlist = await createPlaylist('Road trip');

    const first = await addTracks(playlist.id, [alpha as number, bravo as number]);
    expect(first.entries.map((entry) => entry.track?.path)).toEqual([
      'Rock/1990s/01 Alpha.mp3',
      'Rock/1990s/02 Bravo.ogg',
    ]);
    expect(first.entries.map((entry) => entry.position)).toEqual([0, 1]);
    expect(first.trackCount).toBe(2);

    // Default strategy is "add": duplicates are appended (US6 acceptance 4).
    const withDuplicates = await addTracks(playlist.id, [bravo as number, charlie as number]);
    expect(withDuplicates.entries).toHaveLength(4);
    expect(withDuplicates.entries.map((entry) => entry.track?.path)).toEqual([
      'Rock/1990s/01 Alpha.mp3',
      'Rock/1990s/02 Bravo.ogg',
      'Rock/1990s/02 Bravo.ogg',
      'Rock/1990s/03 Charlie.flac',
    ]);

    // The other answer is "skip": only the new track is added.
    const other = await createPlaylist('Skip list');
    await addTracks(other.id, [alpha as number]);
    const skipped = await addTracks(other.id, [alpha as number, bravo as number], 'skip');
    expect(skipped.entries.map((entry) => entry.track?.path)).toEqual([
      'Rock/1990s/01 Alpha.mp3',
      'Rock/1990s/02 Bravo.ogg',
    ]);
  });

  it('removes entries and keeps positions contiguous; reorder takes the full new order', async () => {
    const [alpha, bravo, charlie] = await ids(
      'Rock/1990s/01 Alpha.mp3',
      'Rock/1990s/02 Bravo.ogg',
      'Rock/1990s/03 Charlie.flac',
    );
    const playlist = await createPlaylist('Road trip');
    const added = await addTracks(playlist.id, [alpha as number, bravo as number, charlie as number]);
    const [entryA, entryB, entryC] = added.entries;
    if (!entryA || !entryB || !entryC) throw new Error('expected three entries');

    const removed = await send('DELETE', `/api/playlists/${playlist.id}/entries`, { entryIds: [entryB.id] });
    expect(removed.status).toBe(200);
    const afterRemove = await json<Playlist>(removed);
    expect(afterRemove.entries.map((entry) => entry.position)).toEqual([0, 1]);
    expect(afterRemove.entries.map((entry) => entry.track?.path)).toEqual([
      'Rock/1990s/01 Alpha.mp3',
      'Rock/1990s/03 Charlie.flac',
    ]);

    const reordered = await send('PATCH', `/api/playlists/${playlist.id}/entries/reorder`, {
      entryIds: [entryC.id, entryA.id],
    });
    expect(reordered.status).toBe(200);
    const afterReorder = await json<Playlist>(reordered);
    expect(afterReorder.entries.map((entry) => entry.position)).toEqual([0, 1]);
    expect(afterReorder.entries.map((entry) => entry.track?.path)).toEqual([
      'Rock/1990s/03 Charlie.flac',
      'Rock/1990s/01 Alpha.mp3',
    ]);

    // A partial order (or an entry from another playlist) is rejected.
    const partial = await send('PATCH', `/api/playlists/${playlist.id}/entries/reorder`, {
      entryIds: [entryA.id],
    });
    expect(partial.status).toBe(400);

    const foreign = await createPlaylist('Foreign');
    const foreignAdded = await addTracks(foreign.id, [bravo as number]);
    const foreignEntry = foreignAdded.entries[0];
    if (!foreignEntry) throw new Error('expected a foreign entry');
    const mixed = await send('PATCH', `/api/playlists/${playlist.id}/entries/reorder`, {
      entryIds: [entryA.id, foreignEntry.id],
    });
    expect(mixed.status).toBe(400);
  });

  it('reports the total duration of the available tracks', async () => {
    const paths = ['Rock/1990s/01 Alpha.mp3', 'Rock/1990s/02 Bravo.ogg'] as const;
    const [alpha, bravo] = await ids(...paths);
    const byPath = await tracksByPath();
    const expected = (byPath.get(paths[0])?.durationMs ?? 0) + (byPath.get(paths[1])?.durationMs ?? 0);

    const playlist = await createPlaylist('Durations');
    const added = await addTracks(playlist.id, [alpha as number, bravo as number]);
    expect(added.totalDurationMs).toBe(expected);
    expect(added.entries[0]?.track?.durationMs).toBeGreaterThan(0);
  });
});

describe('playlist from folder', () => {
  it('expands a folder recursively in display order with the folder name as default', async () => {
    const response = await send('POST', '/api/playlists/from-folder', { folder: 'Rock/1990s' });
    expect(response.status).toBe(201);
    const created = await json<Playlist>(response);

    expect(created.name).toBe('1990s');
    // Files of the folder first (Title/name order), then its sub-folders — the
    // same order the folder view shows, and non-audio files are left out.
    expect(created.entries.map((entry) => entry.track?.path)).toEqual([
      'Rock/1990s/01 Alpha.mp3',
      'Rock/1990s/02 Bravo.ogg',
      'Rock/1990s/03 Charlie.flac',
      'Rock/1990s/Bonus/04 Delta.opus',
    ]);
    expect(created.trackCount).toBe(4);
    expect(created.totalDurationMs).toBeGreaterThan(0);

    const custom = await send('POST', '/api/playlists/from-folder', {
      folder: 'Jazz',
      name: 'Late night',
    });
    expect(custom.status).toBe(201);
    const customPlaylist = await json<Playlist>(custom);
    expect(customPlaylist.name).toBe('Late night');
    expect(customPlaylist.entries.map((entry) => entry.track?.path)).toEqual(['Jazz/Late.wav']);
  });

  it('refuses a folder outside the music folder', async () => {
    const traversal = await send('POST', '/api/playlists/from-folder', { folder: '../outside' });
    expect(traversal.status).toBe(400);

    const missing = await send('POST', '/api/playlists/from-folder', { folder: 'No such folder' });
    expect(missing.status).toBe(404);
  });
});

describe('playlist availability', () => {
  it('marks entries unavailable when the file is deleted and recovers when it returns', async () => {
    const [alpha, bravo] = await ids('Rock/1990s/01 Alpha.mp3', 'Rock/1990s/02 Bravo.ogg');
    const playlist = await createPlaylist('Road trip');
    await addTracks(playlist.id, [alpha as number, bravo as number]);
    const durationBefore = (await getPlaylist(playlist.id)).totalDurationMs;

    const deleted = await send('DELETE', '/api/files', { paths: ['Rock/1990s/01 Alpha.mp3'] });
    expect(deleted.status).toBe(200);

    const unavailable = await getPlaylist(playlist.id);
    expect(unavailable.trackCount).toBe(2);
    expect(unavailable.entries[0]).toMatchObject({ unavailable: true, track: null });
    expect(unavailable.entries[0]?.track).toBeNull();
    expect(unavailable.totalDurationMs).toBeLessThan(durationBefore);

    // An external tool copies the same file back: the entry recovers by content.
    music.copyFixture('tagged.mp3', 'Rock/1990s/01 Alpha.mp3');
    await scanLibrary({ db: connection.db, musicDir: music.root });

    const recovered = await getPlaylist(playlist.id);
    expect(recovered.entries[0]).toMatchObject({ unavailable: false });
    expect(recovered.entries[0]?.track?.path).toBe('Rock/1990s/01 Alpha.mp3');
    expect(recovered.totalDurationMs).toBe(durationBefore);
  });

  it('removes unavailable entries in one action and skips them in playback order', async () => {
    const [alpha, bravo, charlie] = await ids(
      'Rock/1990s/01 Alpha.mp3',
      'Rock/1990s/02 Bravo.ogg',
      'Rock/1990s/03 Charlie.flac',
    );
    const playlist = await createPlaylist('Road trip');
    await addTracks(playlist.id, [alpha as number, bravo as number, charlie as number]);

    await send('DELETE', '/api/files', { paths: ['Rock/1990s/02 Bravo.ogg'] });
    const unavailable = await getPlaylist(playlist.id);
    expect(unavailable.entries.map((entry) => entry.unavailable)).toEqual([false, true, false]);

    const cleaned = await send('POST', `/api/playlists/${playlist.id}/remove-unavailable`);
    expect(cleaned.status).toBe(200);
    const remaining = await json<Playlist>(cleaned);
    expect(remaining.entries.map((entry) => entry.track?.path)).toEqual([
      'Rock/1990s/01 Alpha.mp3',
      'Rock/1990s/03 Charlie.flac',
    ]);
    expect(remaining.entries.map((entry) => entry.position)).toEqual([0, 1]);
  });

  it('survives an in-app move/rename with the same entry (identity preserved)', async () => {
    const [alpha] = await ids('Rock/1990s/01 Alpha.mp3');
    const playlist = await createPlaylist('Moved');
    const added = await addTracks(playlist.id, [alpha as number]);

    const moved = await send('POST', '/api/files/move', {
      items: ['Rock/1990s/01 Alpha.mp3'],
      destination: 'Jazz',
    });
    expect(moved.status).toBe(200);

    const after = await getPlaylist(playlist.id);
    expect(after.entries[0]?.id).toBe(added.entries[0]?.id);
    expect(after.entries[0]).toMatchObject({ unavailable: false });
    expect(after.entries[0]?.track?.path).toBe('Jazz/01 Alpha.mp3');
  });
});
