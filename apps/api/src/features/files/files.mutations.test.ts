import { existsSync, symlinkSync } from 'node:fs';
import path from 'node:path';
import type { BulkResult, DeletePreview } from '@app/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { DatabaseConnection } from '../../db/client.ts';
import { playlistEntries, playlists, trackFields, tracks } from '../../db/schema.ts';
import { scanLibrary } from '../../index/scanner.ts';
import { createTestDatabase } from '../../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../../test-support/music-dir.ts';

/**
 * Acceptance tests for the file-manipulation half of US3 (spec.md 1–10):
 * create folder, rename with extension rules, bulk move with per-item results,
 * conflicts (replace / keep both / skip), delete with exact recursive counts,
 * path-safety refusals and post-operation reconciliation of the index.
 *
 * These tests talk to the real temporary music folder and the real database;
 * nothing about the file system is mocked (constitution VI).
 */

let music: TempMusicDir;
let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;

function post(route: string, body: unknown): Promise<Response> {
  return Promise.resolve(
    app.request(route, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

function del(route: string, body: unknown): Promise<Response> {
  return Promise.resolve(
    app.request(route, {
      method: 'DELETE',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  );
}

async function body<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function seedPlaylistEntry(trackPath: string, extraField = true): { playlistId: number; trackId: number } {
  const track = connection.db.select().from(tracks).where(eq(tracks.path, trackPath)).get();
  if (!track) throw new Error(`expected an indexed track at ${trackPath}`);

  const list = connection.db
    .insert(playlists)
    .values({ name: 'Road trip', createdAt: 'x', updatedAt: 'x' })
    .returning()
    .get();
  connection.db
    .insert(playlistEntries)
    .values({ playlistId: list.id, trackId: track.id, position: 0, unavailable: false })
    .run();
  if (extraField) {
    connection.db
      .insert(trackFields)
      .values({ trackId: track.id, field: 'title', value: 'Manual title', source: 'manual' })
      .run();
  }
  return { playlistId: list.id, trackId: track.id };
}

beforeEach(async () => {
  music = createTempMusicDir();
  connection = createTestDatabase();

  music.copyFixture('tagged.mp3', 'Album/Song 01.mp3');
  music.copyFixture('tagged.flac', 'Album/Song 02.flac');
  music.copyFixture('untagged.mp3', 'Album/Sub/Song 03.mp3');
  music.writeFile('Album/notes.txt', 'not audio');
  music.mkdir('Target');

  app = createApp({ db: connection.db, musicDir: music.root });
  await scanLibrary({ db: connection.db, musicDir: music.root });
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
});

describe('POST /api/files/folders', () => {
  it('creates a real folder and refuses to create it twice', async () => {
    const first = await post('/api/files/folders', { path: 'Album', name: 'Live' });
    expect(first.status).toBe(201);
    expect(await body(first)).toMatchObject({ path: 'Album/Live' });
    expect(existsSync(music.resolve('Album/Live'))).toBe(true);

    const listing = await body<{ folders: { name: string }[] }>(await app.request('/api/files?path=Album'));
    expect(listing.folders.map((folder) => folder.name)).toContain('Live');

    const duplicate = await post('/api/files/folders', { path: 'Album', name: 'Live' });
    expect(duplicate.status).toBe(409);
    expect((await body<{ error: { code: string } }>(duplicate)).error.code).toBe('CONFLICT');
  });

  it('refuses names with separators or ".." and refuses a symlink escape', async () => {
    for (const name of ['../evil', 'a/b', 'a\\b', '..', '.']) {
      const response = await post('/api/files/folders', { path: 'Album', name });
      expect(response.status).toBe(400);
    }

    // A symlink inside the music folder that points outside must never be a
    // path the app can write through.
    const outside = createTempMusicDir();
    try {
      symlinkSync(outside.root, music.resolve('Album/escape'));
      const escaped = await post('/api/files/folders', { path: 'Album/escape', name: 'Written' });
      expect(escaped.status).toBe(400);
      expect(existsSync(path.join(outside.root, 'Written'))).toBe(false);
    } finally {
      outside.cleanup();
    }
  });
});

describe('POST /api/files/rename', () => {
  it('keeps a file extension when the new name omits one, and keeps the track id', async () => {
    const { playlistId, trackId } = seedPlaylistEntry('Album/Song 01.mp3');

    const response = await post('/api/files/rename', { path: 'Album/Song 01.mp3', newName: 'Intro' });
    expect(response.status).toBe(200);
    expect((await body<{ ok: boolean }>(response)).ok).toBe(true);

    expect(existsSync(music.resolve('Album/Intro.mp3'))).toBe(true);
    expect(existsSync(music.resolve('Album/Song 01.mp3'))).toBe(false);

    const track = connection.db.select().from(tracks).where(eq(tracks.id, trackId)).get();
    // Acceptance 4: the same Track.id still backs playlists, metadata and queue.
    expect(track).toMatchObject({ id: trackId, path: 'Album/Intro.mp3', name: 'Intro.mp3' });
    const entry = connection.db
      .select()
      .from(playlistEntries)
      .where(eq(playlistEntries.playlistId, playlistId))
      .get();
    expect(entry?.trackId).toBe(trackId);
    expect(entry?.unavailable).toBe(false);
  });

  it('keeps an explicitly edited extension and takes it as the new one', async () => {
    const response = await post('/api/files/rename', {
      path: 'Album/Song 01.mp3',
      newName: 'Intro.flac',
    });
    expect(response.status).toBe(200);
    expect(existsSync(music.resolve('Album/Intro.flac'))).toBe(true);
  });

  it('renames a folder and updates every track path beneath it (same ids, no metadata loss)', async () => {
    const track = connection.db.select().from(tracks).where(eq(tracks.path, 'Album/Sub/Song 03.mp3')).get();
    if (!track) throw new Error('expected the nested track to be indexed');

    const response = await post('/api/files/rename', { path: 'Album', newName: 'Recordings' });
    expect(response.status).toBe(200);
    expect(existsSync(music.resolve('Recordings/Sub/Song 03.mp3'))).toBe(true);

    const moved = connection.db.select().from(tracks).where(eq(tracks.id, track.id)).get();
    expect(moved?.path).toBe('Recordings/Sub/Song 03.mp3');
    // TrackField overrides are never discarded by a move/rename (acceptance 4).
    connection.db
      .insert(trackFields)
      .values({ trackId: track.id, field: 'artist', value: 'Kept', source: 'manual' })
      .run();
    const fields = connection.db.select().from(trackFields).where(eq(trackFields.trackId, track.id)).all();
    expect(fields.map((field) => field.value)).toEqual(['Kept']);
  });

  it('asks for a conflict resolution and honours replace / keep both / skip', async () => {
    music.copyFixture('tagged.flac', 'Album/Existing.mp3');

    const ask = await post('/api/files/rename', { path: 'Album/Song 01.mp3', newName: 'Existing.mp3' });
    expect(ask.status).toBe(409);
    const conflict = await body<{ error: { code: string; message: string } }>(ask);
    expect(conflict.error.code).toBe('CONFLICT');
    expect(conflict.error.message).toContain('already exists');

    const keepBoth = await post('/api/files/rename', {
      path: 'Album/Song 01.mp3',
      newName: 'Existing.mp3',
      conflict: 'keepBoth',
    });
    expect(keepBoth.status).toBe(200);
    expect(existsSync(music.resolve('Album/Existing (2).mp3'))).toBe(true);
    expect(existsSync(music.resolve('Album/Existing.mp3'))).toBe(true);

    const replace = await post('/api/files/rename', {
      path: 'Album/Existing (2).mp3',
      newName: 'Existing.mp3',
      conflict: 'replace',
    });
    expect(replace.status).toBe(200);
    expect(existsSync(music.resolve('Album/Existing.mp3'))).toBe(true);
    expect(existsSync(music.resolve('Album/Existing (2).mp3'))).toBe(false);

    const skip = await post('/api/files/rename', {
      path: 'Album/Song 02.flac',
      newName: 'Existing.mp3',
      conflict: 'skip',
    });
    expect(skip.status).toBe(200);
    expect((await body<{ ok: boolean }>(skip)).ok).toBe(false);
    expect(existsSync(music.resolve('Album/Song 02.flac'))).toBe(true);
  });

  it('refuses unsafe new names and a missing source', async () => {
    for (const newName of ['../escape', 'a/b', 'a\\b']) {
      const response = await post('/api/files/rename', { path: 'Album/Song 01.mp3', newName });
      expect(response.status).toBe(400);
    }
    const missing = await post('/api/files/rename', { path: 'Album/Nope.mp3', newName: 'Still' });
    expect(missing.status).toBe(404);
  });
});

describe('POST /api/files/move', () => {
  it('moves a bulk selection and reports per-item results without stopping on a failure', async () => {
    const response = await post('/api/files/move', {
      items: ['Album/Song 01.mp3', 'Album/Missing.mp3', 'Album/Sub'],
      destination: 'Target',
    });
    expect(response.status).toBe(200);
    const result = await body<BulkResult>(response);

    // Acceptance 3 + FR-025: one failure never hides the successes.
    expect(result.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ path: 'Album/Song 01.mp3', status: 'done' }),
        expect.objectContaining({ path: 'Album/Missing.mp3', status: 'failed' }),
        expect.objectContaining({ path: 'Album/Sub', status: 'done' }),
      ]),
    );
    expect(existsSync(music.resolve('Target/Song 01.mp3'))).toBe(true);
    expect(existsSync(music.resolve('Target/Sub/Song 03.mp3'))).toBe(true);

    const moved = connection.db.select().from(tracks).where(eq(tracks.path, 'Target/Sub/Song 03.mp3')).get();
    expect(moved).toBeDefined();
  });

  it('refuses to move a folder into itself or its own sub-folder', async () => {
    const response = await post('/api/files/move', {
      items: ['Album'],
      destination: 'Album/Sub',
    });
    expect(response.status).toBe(200);
    const result = await body<BulkResult>(response);
    expect(result.items[0]).toMatchObject({ path: 'Album', status: 'failed' });
    expect(existsSync(music.resolve('Album/Sub/Song 03.mp3'))).toBe(true);
  });

  it('asks for a conflict once, then applies one strategy to all remaining conflicts', async () => {
    music.copyFixture('tagged.flac', 'Target/Song 01.mp3');
    music.copyFixture('tagged.flac', 'Target/Song 03.mp3');

    const ask = await post('/api/files/move', {
      items: ['Album/Song 01.mp3', 'Album/Sub/Song 03.mp3'],
      destination: 'Target',
    });
    expect(ask.status).toBe(409);
    expect(existsSync(music.resolve('Album/Song 01.mp3'))).toBe(true);
    expect(existsSync(music.resolve('Album/Sub/Song 03.mp3'))).toBe(true);

    const kept = await post('/api/files/move', {
      items: ['Album/Song 01.mp3', 'Album/Sub/Song 03.mp3'],
      destination: 'Target',
      conflict: 'keepBoth',
    });
    expect(kept.status).toBe(200);
    const result = await body<BulkResult>(kept);
    expect(result.items.every((item) => item.status === 'done')).toBe(true);
    expect(existsSync(music.resolve('Target/Song 01 (2).mp3'))).toBe(true);
    expect(existsSync(music.resolve('Target/Song 03 (2).mp3'))).toBe(true);

    music.copyFixture('tagged.flac', 'Target/Song 02.flac');
    const skipped = await post('/api/files/move', {
      items: ['Album/Song 02.flac'],
      destination: 'Target',
      conflict: 'skip',
    });
    expect(skipped.status).toBe(200);
    expect(existsSync(music.resolve('Target/Song 02.flac'))).toBe(true);
    expect(existsSync(music.resolve('Album/Song 02.flac'))).toBe(true);
  });

  it('rejects unsafe source paths, a missing destination and an absolute destination', async () => {
    expect((await post('/api/files/move', { items: ['../escape'], destination: 'Target' })).status).toBe(400);
    expect(
      (await post('/api/files/move', { items: ['Album/Song 01.mp3'], destination: 'Nope' })).status,
    ).toBe(404);
    expect(
      (await post('/api/files/move', { items: ['Album/Song 01.mp3'], destination: '/etc' })).status,
    ).toBe(400);
  });
});

describe('POST /api/files/delete-preview and DELETE /api/files', () => {
  it('previews exact recursive counts including nested content', async () => {
    const response = await post('/api/files/delete-preview', { paths: ['Album'] });
    expect(response.status).toBe(200);
    // Album + Sub are folders; 3 audio files + notes.txt are files.
    expect(await body<DeletePreview>(response)).toEqual({ folders: 2, files: 4 });
  });

  it('deletes permanently: disk removed, Track gone, metadata discarded, playlist entry unavailable', async () => {
    const { playlistId, trackId } = seedPlaylistEntry('Album/Song 01.mp3');

    const response = await del('/api/files', { paths: ['Album/Song 01.mp3', 'Album/Sub'] });
    expect(response.status).toBe(200);
    const result = await body<BulkResult>(response);
    expect(result.items.map((item) => item.status)).toEqual(['done', 'done']);

    expect(existsSync(music.resolve('Album/Song 01.mp3'))).toBe(false);
    expect(existsSync(music.resolve('Album/Sub'))).toBe(false);
    // Acceptance 7: metadata edits are discarded with the tracks.
    expect(connection.db.select().from(tracks).where(eq(tracks.id, trackId)).get()).toBeUndefined();
    expect(
      connection.db.select().from(trackFields).where(eq(trackFields.trackId, trackId)).all(),
    ).toHaveLength(0);
    const entry = connection.db
      .select()
      .from(playlistEntries)
      .where(eq(playlistEntries.playlistId, playlistId))
      .get();
    expect(entry).toMatchObject({ trackId, unavailable: true });
  });

  it('refuses unsafe delete paths', async () => {
    const response = await del('/api/files', { paths: ['../outside'] });
    expect(response.status).toBe(400);
  });
});
