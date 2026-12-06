import { renameSync, rmSync, writeFileSync } from 'node:fs';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection } from '../db/client.ts';
import { playlistEntries, playlists, tracks } from '../db/schema.ts';
import { createTestDatabase } from '../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../test-support/music-dir.ts';
import { scanLibrary } from './scanner.ts';
import { createLibraryWatcher, type LibraryWatcher } from './watcher.ts';

let music: TempMusicDir;
let connection: DatabaseConnection;
let watcher: LibraryWatcher;

beforeEach(() => {
  music = createTempMusicDir();
  connection = createTestDatabase();
  watcher = createLibraryWatcher({
    db: connection.db,
    musicDir: music.root,
    debounceMs: 60,
    settleMs: 600,
    restoreTtlMs: 5_000,
  });
});

afterEach(async () => {
  await watcher.close();
  connection.sqlite.close();
  music.cleanup();
});

async function waitFor<T>(read: () => T | undefined | null | false, timeoutMs = 10_000): Promise<T> {
  const started = Date.now();
  for (;;) {
    const value = read();
    if (value) return value;
    if (Date.now() - started > timeoutMs) throw new Error('Timed out waiting for the watcher');
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

const trackAt = (relative: string) =>
  connection.db.select().from(tracks).where(eq(tracks.path, relative)).get();

describe('library watcher', () => {
  it('indexes a file added externally', async () => {
    await watcher.ready();
    music.copyFixture('tagged.mp3', 'Rock/New song.mp3');

    const row = await waitFor(() => trackAt('Rock/New song.mp3'));
    expect(row.tagTitle).toBe('Undertone Test Tone');
    expect(await watcher.isSuppressed()).toBe(false);
  });

  it('updates a file changed externally', async () => {
    music.copyFixture('tagged.mp3', 'Song.mp3');
    await scanLibrary({ db: connection.db, musicDir: music.root });
    await watcher.ready();

    writeFileSync(music.resolve('Song.mp3'), Buffer.alloc(40_000, 3));

    const row = await waitFor(() => {
      const current = trackAt('Song.mp3');
      return current && current.size === 40_000 ? current : undefined;
    });
    expect(row.path).toBe('Song.mp3');
  });

  it('keeps the Track.id when a file is renamed externally', async () => {
    music.copyFixture('tagged.mp3', 'Old name.mp3');
    await scanLibrary({ db: connection.db, musicDir: music.root });
    const before = trackAt('Old name.mp3');
    expect(before).toBeDefined();
    await watcher.ready();

    renameSync(music.resolve('Old name.mp3'), music.resolve('New name.mp3'));

    const moved = await waitFor(() => {
      const renamed = trackAt('New name.mp3');
      return renamed && !trackAt('Old name.mp3') ? renamed : undefined;
    });
    expect(moved.id).toBe(before?.id);
    expect(moved.tagArtist).toBe('Fixture Artist');
  });

  it('removes a file deleted externally and marks its playlist entry unavailable', async () => {
    music.copyFixture('tagged.mp3', 'Gone.mp3');
    await scanLibrary({ db: connection.db, musicDir: music.root });
    const track = trackAt('Gone.mp3');
    expect(track).toBeDefined();
    connection.db.insert(playlists).values({ name: 'Work', createdAt: 'x', updatedAt: 'x' }).run();
    connection.db
      .insert(playlistEntries)
      .values({ playlistId: 1, trackId: track?.id as number, position: 0, unavailable: false })
      .run();
    await watcher.ready();

    rmSync(music.resolve('Gone.mp3'));

    await waitFor(() => trackAt('Gone.mp3') === undefined);
    const entry = connection.db.select().from(playlistEntries).get();
    expect(entry?.unavailable).toBe(true);
  });

  it('ignores events while an in-app operation is suppressed', async () => {
    await watcher.ready();

    await watcher.suppress(async () => {
      music.copyFixture('tagged.mp3', 'Suppressed.mp3');
    });

    await new Promise((resolve) => setTimeout(resolve, 800));
    expect(trackAt('Suppressed.mp3')).toBeUndefined();

    // After the settle window ordinary events are handled again.
    music.copyFixture('tagged.mp3', 'Normal.mp3');
    await waitFor(() => trackAt('Normal.mp3'));
  });
});
