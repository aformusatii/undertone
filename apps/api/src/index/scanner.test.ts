import { renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { DatabaseConnection, Db } from '../db/client.ts';
import { playlistEntries, playlists, tracks } from '../db/schema.ts';
import { createTestDatabase } from '../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../test-support/music-dir.ts';
import { buildSearchText, indexFile, normalizeForSearch, scanLibrary, titleFromFileName } from './scanner.ts';

let music: TempMusicDir;
let connection: DatabaseConnection;
let db: Db;

beforeEach(() => {
  music = createTempMusicDir();
  connection = createTestDatabase();
  db = connection.db;
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
});

const scan = () => scanLibrary({ db, musicDir: music.root, now: () => new Date('2026-12-05T10:00:00.000Z') });

function tracksInDb() {
  return db.select().from(tracks).all();
}

describe('search text helpers', () => {
  it('lowercases and strips accents', () => {
    expect(normalizeForSearch('Chișinău — CÂMPEANU')).toBe('chisinau — campeanu');
  });

  it('builds a haystack from tags, file name and folder', () => {
    const text = buildSearchText(
      {
        tagTitle: 'Blue in the Lamplight',
        tagArtist: 'Ilinca Moraru Trio',
        tagAlbum: null,
        tagAlbumArtist: null,
        tagGenre: null,
        tagYear: null,
        tagComposer: null,
      },
      'Song A.mp3',
      'Jazz/Late Night',
    );
    expect(text).toContain('blue in the lamplight');
    expect(text).toContain('song a');
    expect(text).toContain('jazz/late night');
  });

  it('falls back to the file name without extension for the title', () => {
    expect(titleFromFileName('live_set_2023-03-11.mp3')).toBe('live_set_2023-03-11');
    expect(titleFromFileName('no-extension')).toBe('no-extension');
  });
});

describe('scanLibrary', () => {
  it('indexes audio files and ignores folders, dot-files and non-audio files', async () => {
    music.copyFixture('tagged.mp3', 'Rock/1990s/Song A.mp3');
    music.copyFixture('tagged.flac', 'Rock/1990s/Song B.flac');
    music.copyFixture('untagged.ogg', 'Jazz/Chișinău.ogg');
    music.writeFile('Jazz/notes.txt', 'not audio');
    music.writeFile('Jazz/.hidden.mp3', 'hidden');
    music.writeFile('.staging/song.mp3', 'hidden folder');

    const summary = await scan();
    expect(summary).toMatchObject({ added: 3, updated: 0, removed: 0, moved: 0, total: 3 });

    const rows = tracksInDb().sort((a, b) => a.path.localeCompare(b.path));
    expect(rows.map((row) => row.path)).toEqual([
      'Jazz/Chișinău.ogg',
      'Rock/1990s/Song A.mp3',
      'Rock/1990s/Song B.flac',
    ]);
    expect(rows[1]?.tagTitle).toBe('Undertone Test Tone');
    expect(rows[1]?.durationMs).toBeGreaterThan(1000);
    expect(rows[1]?.format).toBe('mp3');
    expect(rows[1]?.addedAt).toBe('2026-12-05T10:00:00.000Z');
    // Untagged: tags stay empty and search text includes the file name.
    const untagged = rows.find((row) => row.path.endsWith('.ogg'));
    expect(untagged?.tagTitle).toBeNull();
    expect(untagged?.searchText).toContain('chisinau');
  });

  it('is a no-op on a second scan', async () => {
    music.copyFixture('tagged.mp3', 'Song A.mp3');
    await scan();
    const summary = await scan();
    expect(summary).toMatchObject({ added: 0, updated: 0, removed: 0, moved: 0, total: 1 });
  });

  it('recognises an external rename as a move and keeps the Track.id', async () => {
    music.copyFixture('tagged.mp3', 'a/Song A.mp3');
    await scan();
    const before = tracksInDb()[0];
    expect(before).toBeDefined();

    renameSync(music.resolve('a/Song A.mp3'), music.resolve('a/Song A (renamed).mp3'));
    const summary = await scan();

    expect(summary).toMatchObject({ moved: 1, added: 0, removed: 0 });
    const rows = tracksInDb();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(before?.id);
    expect(rows[0]?.path).toBe('a/Song A (renamed).mp3');
  });

  it('adds a file created externally and updates one changed in place', async () => {
    music.copyFixture('tagged.mp3', 'Song A.mp3');
    await scan();
    const before = tracksInDb()[0];

    writeFileSync(music.resolve('Song A.mp3'), Buffer.alloc(50_000, 9));
    music.copyFixture('tagged.flac', 'Song B.flac');
    const summary = await scan();

    expect(summary).toMatchObject({ updated: 1, added: 1, total: 2 });
    const rows = tracksInDb();
    expect(rows.find((row) => row.path === 'Song A.mp3')?.id).toBe(before?.id);
    expect(rows.find((row) => row.path === 'Song A.mp3')?.size).toBe(50_000);
  });

  it('removes a vanished file and marks its playlist entry unavailable', async () => {
    music.copyFixture('tagged.mp3', 'Song A.mp3');
    await scan();
    const track = tracksInDb()[0];
    expect(track).toBeDefined();

    db.insert(playlists).values({ name: 'Work', createdAt: 'x', updatedAt: 'x' }).run();
    db.insert(playlistEntries)
      .values({ playlistId: 1, trackId: track?.id as number, position: 0, unavailable: false })
      .run();

    rmSync(music.resolve('Song A.mp3'));
    const summary = await scan();

    expect(summary).toMatchObject({ removed: 1, total: 0 });
    expect(tracksInDb()).toHaveLength(0);
    const entry = db.select().from(playlistEntries).where(eq(playlistEntries.playlistId, 1)).get();
    expect(entry?.unavailable).toBe(true);
  });

  it('reports progress while scanning', async () => {
    music.copyFixture('tagged.mp3', 'One.mp3');
    music.copyFixture('tagged.mp3', 'Two.mp3');
    const seen: number[] = [];
    await scanLibrary({
      db,
      musicDir: music.root,
      onProgress: (progress) => seen.push(progress.done),
    });
    expect(seen).toEqual([1, 2]);
  });
});

describe('indexFile', () => {
  it('indexes a single new file and skips it while unchanged', async () => {
    const file = music.copyFixture('tagged.mp3', 'Rock/New.mp3');
    const first = await indexFile(db, music.root, 'Rock/New.mp3');
    expect(first.status).toBe('added');
    expect(first.trackId).toBeGreaterThan(0);

    const second = await indexFile(db, music.root, 'Rock/New.mp3');
    expect(second.status).toBe('unchanged');

    writeFileSync(file, Buffer.alloc(30_000, 5));
    const third = await indexFile(db, music.root, 'Rock/New.mp3');
    expect(third).toMatchObject({ status: 'updated', trackId: first.trackId });
  });

  it('refuses paths that escape the music folder', async () => {
    await expect(indexFile(db, music.root, '../outside.mp3')).rejects.toThrow(/music folder/);
  });

  it('stores the display name as the POSIX basename', async () => {
    music.copyFixture('tagged.mp3', 'Rock/Song A.mp3');
    await indexFile(db, music.root, 'Rock/Song A.mp3');
    const row = db.select().from(tracks).where(eq(tracks.path, 'Rock/Song A.mp3')).get();
    expect(row?.name).toBe('Song A.mp3');
    expect(path.posix.dirname(row?.path as string)).toBe('Rock');
  });
});
