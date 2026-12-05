import { readFileSync, rmSync, symlinkSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../app.ts';
import type { DatabaseConnection } from '../db/client.ts';
import { tracks } from '../db/schema.ts';
import { createTestDatabase } from '../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../test-support/music-dir.ts';

let music: TempMusicDir;
let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;
let filePath: string;
let fileSize: number;

beforeEach(() => {
  music = createTempMusicDir();
  connection = createTestDatabase();
  app = createApp({ db: connection.db, musicDir: music.root });

  music.copyFixture('tagged.mp3', 'Rock/Song A.mp3');
  filePath = music.resolve('Rock/Song A.mp3');
  fileSize = readFileSync(filePath).byteLength;

  connection.db
    .insert(tracks)
    .values({
      path: 'Rock/Song A.mp3',
      name: 'Song A.mp3',
      contentHash: 'hash',
      size: fileSize,
      mtimeMs: 1,
      format: 'mp3',
      durationMs: 2_400,
      addedAt: '2026-12-05T10:00:00.000Z',
      modifiedAt: '2026-12-05T10:00:00.000Z',
    })
    .run();
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
});

function bytesOf(body: ArrayBuffer): Buffer {
  return Buffer.from(body);
}

describe('GET /api/stream/:trackId', () => {
  it('serves the whole file with range support advertised', async () => {
    const response = await app.request('/api/stream/1');
    expect(response.status).toBe(200);
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    expect(response.headers.get('content-type')).toBe('audio/mpeg');
    expect(Number(response.headers.get('content-length'))).toBe(fileSize);
    const body = bytesOf(await response.arrayBuffer());
    expect(body.equals(readFileSync(filePath))).toBe(true);
  });

  it('serves a closed byte range as 206 with Content-Range', async () => {
    const response = await app.request('/api/stream/1', { headers: { Range: 'bytes=0-99' } });
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe(`bytes 0-99/${fileSize}`);
    expect(Number(response.headers.get('content-length'))).toBe(100);
    expect(response.headers.get('accept-ranges')).toBe('bytes');
    const body = bytesOf(await response.arrayBuffer());
    expect(body.equals(readFileSync(filePath).subarray(0, 100))).toBe(true);
  });

  it('serves an open-ended range to the end of the file', async () => {
    const start = 1_000;
    const response = await app.request('/api/stream/1', { headers: { Range: `bytes=${start}-` } });
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe(`bytes ${start}-${fileSize - 1}/${fileSize}`);
    const body = bytesOf(await response.arrayBuffer());
    expect(body.equals(readFileSync(filePath).subarray(start))).toBe(true);
  });

  it('serves a suffix range (the last N bytes)', async () => {
    const response = await app.request('/api/stream/1', { headers: { Range: 'bytes=-50' } });
    expect(response.status).toBe(206);
    expect(response.headers.get('content-range')).toBe(`bytes ${fileSize - 50}-${fileSize - 1}/${fileSize}`);
    expect(bytesOf(await response.arrayBuffer()).equals(readFileSync(filePath).subarray(fileSize - 50))).toBe(
      true,
    );
  });

  it('answers an unsatisfiable range with 416 and no body', async () => {
    const response = await app.request('/api/stream/1', { headers: { Range: `bytes=${fileSize}-` } });
    expect(response.status).toBe(416);
    expect(response.headers.get('content-range')).toBe(`bytes */${fileSize}`);
  });

  it('returns 404 for an unknown track id', async () => {
    const response = await app.request('/api/stream/999');
    expect(response.status).toBe(404);
    const body = (await response.json()) as { error: { code: string } };
    expect(body.error.code).toBe('NOT_FOUND');
  });

  it('returns 404 when the indexed file has disappeared', async () => {
    rmSync(filePath);
    const response = await app.request('/api/stream/1');
    expect(response.status).toBe(404);
  });

  it('refuses a symlink that escapes the music folder', async () => {
    const outside = createTempMusicDir();
    try {
      symlinkSync(outside.root, music.resolve('escape'));
      connection.db
        .insert(tracks)
        .values({
          path: 'escape/song.mp3',
          name: 'song.mp3',
          contentHash: 'h2',
          size: 10,
          mtimeMs: 1,
          format: 'mp3',
          durationMs: 1_000,
          addedAt: '2026-12-05T10:00:00.000Z',
          modifiedAt: '2026-12-05T10:00:00.000Z',
        })
        .run();

      const response = await app.request('/api/stream/2');
      expect(response.status).toBe(400);
      const body = (await response.json()) as { error: { message: string } };
      expect(body.error.message).toMatch(/music folder/);
    } finally {
      outside.cleanup();
    }
  });
});
