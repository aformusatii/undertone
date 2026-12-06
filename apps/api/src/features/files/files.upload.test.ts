import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { BulkResult } from '@app/shared';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { DatabaseConnection } from '../../db/client.ts';
import { tracks } from '../../db/schema.ts';
import { createTestDatabase } from '../../test-support/db.ts';
import { createTempMusicDir, FIXTURES_DIR, type TempMusicDir } from '../../test-support/music-dir.ts';
import { DEFAULT_MAX_UPLOAD_BYTES } from './files.upload.ts';

/**
 * Acceptance tests for US4 uploads (spec.md 1–7, FR-030–033). Requests are
 * real multipart bodies parsed as streams; files land in a real temporary music
 * folder and are indexed by the real database. Nothing external is contacted.
 */

const BOUNDARY = '----undertone-upload-test';

type Part =
  | { kind: 'field'; name: string; value: string }
  | { kind: 'file'; name: string; filename: string; content: Buffer };

function multipart(parts: Part[]): { body: Buffer; contentType: string } {
  const chunks: Buffer[] = [];
  for (const part of parts) {
    chunks.push(Buffer.from(`--${BOUNDARY}\r\n`));
    if (part.kind === 'field') {
      chunks.push(Buffer.from(`Content-Disposition: form-data; name="${part.name}"\r\n\r\n`));
      chunks.push(Buffer.from(`${part.value}\r\n`));
      continue;
    }
    chunks.push(
      Buffer.from(
        `Content-Disposition: form-data; name="${part.name}"; filename="${part.filename}"\r\n` +
          'Content-Type: application/octet-stream\r\n\r\n',
      ),
    );
    chunks.push(part.content);
    chunks.push(Buffer.from('\r\n'));
  }
  chunks.push(Buffer.from(`--${BOUNDARY}--\r\n`));
  return {
    body: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${BOUNDARY}`,
  };
}

function fixture(name: 'tagged.mp3' | 'tagged.flac' | 'untagged.mp3'): Buffer {
  return readFileSync(path.join(FIXTURES_DIR, name));
}

let music: TempMusicDir;
let connection: DatabaseConnection;
let app: ReturnType<typeof createApp>;

function buildApp(options: { maxUploadBytes?: number } = {}): ReturnType<typeof createApp> {
  return createApp({ db: connection.db, musicDir: music.root, ...options });
}

function upload(parts: Part[]): Promise<Response> {
  const { body, contentType } = multipart(parts);
  return Promise.resolve(
    app.request('/api/files/upload', {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: new Uint8Array(body),
    }),
  );
}

async function json<T>(response: Response): Promise<T> {
  return (await response.json()) as T;
}

function partFilesIn(relativeFolder: string): string[] {
  try {
    return readdirSync(music.resolve(relativeFolder)).filter((name) => name.includes('.part'));
  } catch {
    return [];
  }
}

beforeEach(() => {
  music = createTempMusicDir();
  connection = createTestDatabase();
  music.copyFixture('tagged.mp3', 'Existing/Song.mp3');
  music.copyFixture('tagged.flac', 'Existing/Deep/Song.flac');
  music.writeFile('Existing/notes.txt', 'not audio');
  music.mkdir('Incoming');
  app = buildApp();
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
});

describe('POST /api/files/upload', () => {
  it('writes files into the destination, preserves dropped sub-folders and indexes immediately', async () => {
    const response = await upload([
      { kind: 'field', name: 'destination', value: 'Incoming' },
      {
        kind: 'field',
        name: 'paths',
        value: JSON.stringify(['Album/New Song.mp3', 'Album/Sub/Deep Song.flac']),
      },
      { kind: 'file', name: 'files', filename: 'New Song.mp3', content: fixture('tagged.mp3') },
      { kind: 'file', name: 'files', filename: 'Deep Song.flac', content: fixture('tagged.flac') },
    ]);

    expect(response.status).toBe(200);
    const result = await json<BulkResult>(response);
    expect(result.items).toEqual([
      { path: 'Incoming/Album/New Song.mp3', status: 'done', reason: null },
      { path: 'Incoming/Album/Sub/Deep Song.flac', status: 'done', reason: null },
    ]);

    // Acceptance 1: the dropped folder structure is kept exactly.
    expect(readFileSync(music.resolve('Incoming/Album/New Song.mp3')).length).toBeGreaterThan(0);
    expect(readFileSync(music.resolve('Incoming/Album/Sub/Deep Song.flac')).length).toBeGreaterThan(0);

    // Acceptance 6 / FR-033: no manual rescan; tags are already indexed.
    const row = connection.db
      .select()
      .from(tracks)
      .where(eq(tracks.path, 'Incoming/Album/New Song.mp3'))
      .get();
    expect(row).toMatchObject({ tagTitle: 'Undertone Test Tone', tagArtist: 'Fixture Artist' });
    expect(row?.searchText).toContain('undertone test tone');

    // No temporary files are left behind.
    expect(partFilesIn('Incoming')).toEqual([]);
  });

  it('accepts an upload into the music root when no destination is given', async () => {
    const response = await upload([
      { kind: 'field', name: 'paths', value: JSON.stringify(['Root Upload.mp3']) },
      { kind: 'file', name: 'files', filename: 'Root Upload.mp3', content: fixture('untagged.mp3') },
    ]);

    expect(response.status).toBe(200);
    expect((await json<BulkResult>(response)).items[0]).toMatchObject({
      path: 'Root Upload.mp3',
      status: 'done',
    });
    expect(connection.db.select().from(tracks).where(eq(tracks.path, 'Root Upload.mp3')).get()).toBeDefined();
  });

  it('skips files that are not supported audio, with a reason, and continues with the rest', async () => {
    const response = await upload([
      { kind: 'field', name: 'destination', value: 'Incoming' },
      { kind: 'field', name: 'paths', value: JSON.stringify(['notes.txt', 'Tone.mp3']) },
      { kind: 'file', name: 'files', filename: 'notes.txt', content: Buffer.from('not audio') },
      { kind: 'file', name: 'files', filename: 'Tone.mp3', content: fixture('untagged.mp3') },
    ]);

    expect(response.status).toBe(200);
    const result = await json<BulkResult>(response);
    expect(result.items[0]).toMatchObject({ path: 'Incoming/notes.txt', status: 'skipped' });
    expect(result.items[0]?.reason).toMatch(/not a supported audio file/i);
    expect(result.items[1]).toMatchObject({ path: 'Incoming/Tone.mp3', status: 'done' });
    expect(
      connection.db.select().from(tracks).where(eq(tracks.path, 'Incoming/Tone.mp3')).get(),
    ).toBeDefined();
  });

  it('asks once about a name conflict and applies one strategy to all remaining conflicts', async () => {
    const parts = (conflict?: string): Part[] => [
      { kind: 'field', name: 'destination', value: 'Existing' },
      ...(conflict === undefined ? [] : [{ kind: 'field', name: 'conflict', value: conflict } as Part]),
      { kind: 'field', name: 'paths', value: JSON.stringify(['Song.mp3', 'Deep/Song.flac']) },
      { kind: 'file', name: 'files', filename: 'Song.mp3', content: fixture('untagged.mp3') },
      { kind: 'file', name: 'files', filename: 'Song.flac', content: fixture('untagged.mp3') },
    ];

    // Acceptance 4: without a choice nothing is touched and the owner is asked.
    const ask = await upload(parts());
    expect(ask.status).toBe(409);
    const conflictBody = await json<{
      error: { code: string; message: string; fields: Record<string, string> };
    }>(ask);
    expect(conflictBody.error.code).toBe('CONFLICT');
    expect(conflictBody.error.message).toContain('already exists');
    expect(conflictBody.error.fields.destination).toBe('Existing');
    expect(readFileSync(music.resolve('Existing/Song.mp3'))).toEqual(fixture('tagged.mp3'));
    expect(partFilesIn('Existing')).toEqual([]);
    expect(partFilesIn('Existing/Deep')).toEqual([]);

    // Apply keep both to every conflict in the batch.
    const kept = await upload(parts('keepBoth'));
    expect(kept.status).toBe(200);
    const keptResult = await json<BulkResult>(kept);
    expect(keptResult.items.every((item) => item.status === 'done')).toBe(true);
    expect(readFileSync(music.resolve('Existing/Song (2).mp3'))).toEqual(fixture('untagged.mp3'));
    expect(readFileSync(music.resolve('Existing/Deep/Song (2).flac'))).toEqual(fixture('untagged.mp3'));
    expect(readFileSync(music.resolve('Existing/Song.mp3'))).toEqual(fixture('tagged.mp3'));

    // Replace rewrites the existing file.
    const replaced = await upload(parts('replace'));
    expect(replaced.status).toBe(200);
    expect(readFileSync(music.resolve('Existing/Song.mp3'))).toEqual(fixture('untagged.mp3'));

    // Skip leaves both sides untouched and reports the skip.
    const skipped = await upload(parts('skip'));
    expect(skipped.status).toBe(200);
    const skippedResult = await json<BulkResult>(skipped);
    expect(skippedResult.items.map((item) => item.status)).toEqual(['skipped', 'skipped']);
    expect(skippedResult.items[0]?.reason).toMatch(/already exists/i);
    expect(readFileSync(music.resolve('Existing/Song.mp3'))).toEqual(fixture('untagged.mp3'));

    expect(partFilesIn('Existing')).toEqual([]);
    expect(partFilesIn('Existing/Deep')).toEqual([]);
  });

  it('refuses unsafe paths and never writes outside the music folder', async () => {
    const absolute = await upload([
      { kind: 'field', name: 'destination', value: '/etc' },
      { kind: 'field', name: 'paths', value: JSON.stringify(['evil.mp3']) },
      { kind: 'file', name: 'files', filename: 'evil.mp3', content: fixture('untagged.mp3') },
    ]);
    expect(absolute.status).toBe(400);

    const traversal = await upload([
      { kind: 'field', name: 'destination', value: 'Incoming' },
      { kind: 'field', name: 'paths', value: JSON.stringify(['../escaped.mp3']) },
      { kind: 'file', name: 'files', filename: 'escaped.mp3', content: fixture('untagged.mp3') },
    ]);
    expect(traversal.status).toBe(400);
    expect(readdirSync(music.root).filter((name) => name.includes('escaped'))).toEqual([]);
    expect(partFilesIn('Incoming')).toEqual([]);
  });

  it('enforces the maximum size, removes the partial file and indexes nothing', async () => {
    app = buildApp({ maxUploadBytes: 1_024 });
    const response = await upload([
      { kind: 'field', name: 'destination', value: 'Existing' },
      { kind: 'field', name: 'paths', value: JSON.stringify(['Big.mp3']) },
      { kind: 'file', name: 'files', filename: 'Big.mp3', content: fixture('tagged.mp3') },
    ]);

    expect(response.status).toBe(413);
    expect(readdirSync(music.resolve('Existing'))).not.toContain('Big.mp3');
    expect(partFilesIn('Existing')).toEqual([]);
    expect(
      connection.db.select().from(tracks).where(eq(tracks.path, 'Existing/Big.mp3')).get(),
    ).toBeUndefined();
  });

  it('supports files of at least 2 GB by default (streamed, never buffered)', () => {
    // FR-032: a several-hundred-MB DJ mix must upload; the ceiling is ≥ 2 GB.
    expect(DEFAULT_MAX_UPLOAD_BYTES).toBeGreaterThanOrEqual(2 * 1024 ** 3);
  });

  it('removes the partial file when the upload is interrupted', async () => {
    const prefix = Buffer.from(
      `--${BOUNDARY}\r\nContent-Disposition: form-data; name="destination"\r\n\r\nExisting\r\n` +
        `--${BOUNDARY}\r\nContent-Disposition: form-data; name="paths"\r\n\r\n["Partial.mp3"]\r\n` +
        `--${BOUNDARY}\r\nContent-Disposition: form-data; name="files"; filename="Partial.mp3"\r\n` +
        'Content-Type: audio/mpeg\r\n\r\n',
    );
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array(prefix));
        controller.enqueue(new Uint8Array(fixture('tagged.mp3').subarray(0, 2_000)));
        controller.error(new Error('client disconnected'));
      },
    });

    const response = await app.request('/api/files/upload', {
      method: 'POST',
      headers: { 'Content-Type': `multipart/form-data; boundary=${BOUNDARY}` },
      body,
      // Node's fetch requires this for a streaming request body.
      duplex: 'half',
    } as RequestInit);
    // The client is gone, so only the cleanup is observable.
    expect(response.status).toBe(500);

    // Nothing partial survives, and no bogus track appears.
    expect(partFilesIn('Existing')).toEqual([]);
    expect(
      connection.db.select().from(tracks).where(eq(tracks.path, 'Existing/Partial.mp3')).get(),
    ).toBeUndefined();
  });
});
