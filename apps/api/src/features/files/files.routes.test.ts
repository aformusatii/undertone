import type { FolderList, FolderTree, Track } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { DatabaseConnection } from '../../db/client.ts';
import { createTestDatabase } from '../../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../../test-support/music-dir.ts';

/**
 * Contract tests for the browsing half of US1: listing a real folder (folders
 * before files, hidden/non-audio filtered, breadcrumb parent) and playing the
 * result through the range stream. Acceptance scenarios 1–2.
 */

let music: TempMusicDir;
let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  music = createTempMusicDir();
  connection = createTestDatabase();

  // The e2e-shaped library: a 12-track folder, a nested folder, Unicode names,
  // an untagged file, a root file, and entries that must stay hidden.
  for (let index = 1; index <= 12; index++) {
    music.copyFixture('untagged.mp3', `Rock/1990s/Song ${String(index).padStart(2, '0')}.mp3`);
  }
  music.copyFixture('tagged.flac', 'Jazz/Late Night/Chișinău Rain.flac');
  music.copyFixture('untagged.mp3', 'To sort/live_set_2023-03-11.mp3');
  music.copyFixture('tagged.mp3', 'Loose Song.mp3');
  music.writeFile('To sort/notes.txt', 'not audio');
  music.writeFile('.staging/ignored.mp3', 'hidden folder');

  app = createApp({ db: connection.db, musicDir: music.root });
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
});

function list(path = ''): Promise<Response> {
  return Promise.resolve(app.request(`/api/files?path=${encodeURIComponent(path)}`));
}

async function listOk(path = ''): Promise<FolderList> {
  const response = await list(path);
  expect(response.status).toBe(200);
  return (await response.json()) as FolderList;
}

describe('GET /api/files', () => {
  it('lists the music root with folders before files and no hidden entries', async () => {
    const folder = await listOk();

    expect(folder.path).toBe('');
    expect(folder.parent).toBeNull();
    expect(folder.folders.map((entry) => entry.name)).toEqual(['Jazz', 'Rock', 'To sort']);
    expect(folder.files.map((track) => track.name)).toEqual(['Loose Song.mp3']);
    // Acceptance 1: folders are listed before files, and are a separate array.
    expect(folder.folders.every((entry) => !('durationMs' in entry))).toBe(true);
    expect(folder.folders.map((entry) => entry.name)).not.toContain('.staging');
  });

  it('opens a sub-folder and exposes the breadcrumb parent', async () => {
    const folder = await listOk('Rock/1990s');

    expect(folder.path).toBe('Rock/1990s');
    expect(folder.parent).toBe('Rock');
    expect(folder.files).toHaveLength(12);
    // Displayed order is the order the rest of the list is queued in (FR-041).
    expect(folder.files.map((track) => track.title)).toEqual(
      Array.from({ length: 12 }, (_, index) => `Song ${String(index + 1).padStart(2, '0')}`),
    );
    expect(folder.files[0]).toMatchObject({
      name: 'Song 01.mp3',
      title: 'Song 01',
      artist: null,
      durationMs: 1_646,
    });
  });

  it('gives an untagged file its file name as Title and hides non-audio files', async () => {
    const folder = await listOk('To sort');

    expect(folder.files.map((track) => track.name)).toEqual(['live_set_2023-03-11.mp3']);
    expect(folder.files[0]?.title).toBe('live_set_2023-03-11');
    expect(folder.files[0]?.artist).toBeNull();
  });

  it('counts the tracks in each child folder', async () => {
    const root = await listOk();
    const rock = root.folders.find((entry) => entry.name === 'Rock');
    expect(rock?.trackCount).toBe(0); // Rock only contains the 1990s sub-folder

    const rockFolder = await listOk('Rock');
    expect(rockFolder.folders).toEqual([{ name: '1990s', path: 'Rock/1990s', trackCount: 12 }]);
  });

  it('keeps Unicode folder and file names intact', async () => {
    const folder = await listOk('Jazz/Late Night');
    expect(folder.files.map((track) => track.name)).toEqual(['Chișinău Rain.flac']);
    expect(folder.files[0]?.title).toBe('Undertone Test Tone');
    expect(folder.files[0]?.artist).toBe('Fixture Artist');
    expect(folder.parent).toBe('Jazz');
  });

  it('answers a missing folder with 404 and an unsafe path with 400', async () => {
    const missing = await list('Rock/Does not exist');
    expect(missing.status).toBe(404);
    expect(((await missing.json()) as { error: { code: string } }).error.code).toBe('NOT_FOUND');

    const unsafe = await list('../outside');
    expect(unsafe.status).toBe(400);
    expect(((await unsafe.json()) as { error: { code: string } }).error.code).toBe('VALIDATION_ERROR');
  });

  it('indexes a folder on first browse and never duplicates it on the next call', async () => {
    const first = await listOk('Rock/1990s');
    const second = await listOk('Rock/1990s');
    expect(first.files.map((track) => track.id)).toEqual(second.files.map((track) => track.id));
    expect(first.files).toHaveLength(12);
  });
});

describe('GET /api/files/tree', () => {
  it('returns the nested folder tree without hidden folders', async () => {
    const response = await app.request('/api/files/tree');
    expect(response.status).toBe(200);
    const tree = (await response.json()) as FolderTree;

    expect(tree.name).toBe('Music');
    expect(tree.path).toBe('');
    expect(tree.children?.map((child) => child.name)).toEqual(['Jazz', 'Rock', 'To sort']);
    const jazz = tree.children?.find((child) => child.name === 'Jazz');
    expect(jazz?.children?.map((child) => child.name)).toEqual(['Late Night']);
  });
});

describe('GET /api/stream/:trackId', () => {
  async function firstTrack(): Promise<Track> {
    const folder = await listOk('Rock/1990s');
    const track = folder.files[0];
    if (!track) throw new Error('the fixture folder must contain a track');
    return track;
  }

  it('streams the file listed by the folder endpoint, with range support for seek', async () => {
    const track = await firstTrack();

    const full = await app.request(`/api/stream/${track.id}`);
    expect(full.status).toBe(200);
    expect(full.headers.get('accept-ranges')).toBe('bytes');

    const partial = await app.request(`/api/stream/${track.id}`, { headers: { Range: 'bytes=0-99' } });
    expect(partial.status).toBe(206);
    expect(partial.headers.get('content-range')).toMatch(/^bytes 0-99\/\d+$/);
  });

  it('rejects an unsatisfiable range and an unknown track', async () => {
    const track = await firstTrack();
    const full = await app.request(`/api/stream/${track.id}`);
    const size = (await full.arrayBuffer()).byteLength;

    const unsatisfiable = await app.request(`/api/stream/${track.id}`, {
      headers: { Range: `bytes=${size}-` },
    });
    expect(unsatisfiable.status).toBe(416);

    const unknown = await app.request('/api/stream/999999');
    expect(unknown.status).toBe(404);
  });
});
