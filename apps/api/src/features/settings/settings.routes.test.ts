import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { LibraryStats, RescanStatus, Settings } from '@app/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../app.ts';
import type { DatabaseConnection } from '../../db/client.ts';
import { tracks } from '../../db/schema.ts';
import { createLibraryIndex, type LibraryIndex } from '../../index/rescan.ts';
import { createTestDatabase } from '../../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../../test-support/music-dir.ts';
import { ensureSettingsRow } from './settings.repository.ts';

let music: TempMusicDir;
let connection: DatabaseConnection;
let libraryIndex: LibraryIndex;
let app: ReturnType<typeof createApp>;

beforeEach(() => {
  music = createTempMusicDir();
  connection = createTestDatabase();
  ensureSettingsRow(connection.db, music.root);
  libraryIndex = createLibraryIndex({
    db: connection.db,
    musicDir: music.root,
    now: () => new Date('2026-12-05T12:00:00.000Z'),
    runScan: async () => ({ added: 0, moved: 0, removed: 0, updated: 0, total: 0 }),
  });
  app = createApp({ db: connection.db, musicDir: music.root, libraryIndex });
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
});

async function getSettings(): Promise<Settings> {
  const response = await app.request('/api/settings');
  expect(response.status).toBe(200);
  return (await response.json()) as Settings;
}

function patch(body: unknown) {
  return app.request('/api/settings', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

function insertTrack(overrides: Record<string, unknown> = {}) {
  connection.db
    .insert(tracks)
    .values({
      path: 'Rock/Song.mp3',
      name: 'Song.mp3',
      contentHash: 'hash',
      size: 1_000_000,
      mtimeMs: 1,
      format: 'mp3',
      durationMs: 200_000,
      addedAt: '2026-12-05T10:00:00.000Z',
      modifiedAt: '2026-12-05T10:00:00.000Z',
      ...overrides,
    })
    .run();
}

describe('GET /api/settings', () => {
  it('returns the single settings row with the read-only music folder', async () => {
    const settings = await getSettings();
    expect(settings.musicDir).toBe(music.root);
    expect(settings.autoLookupEnabled).toBe(true);
    expect(settings.historyEnabled).toBe(true);
    expect(settings.theme).toEqual({ preset: 'blue', accent: null, neutralTone: null });
    expect(settings.providers.map((provider) => provider.providerId)).toContain('musicbrainz');
  });
});

describe('PATCH /api/settings', () => {
  it('updates theme, feature flags and AI config', async () => {
    const response = await patch({
      autoLookupEnabled: false,
      historyEnabled: false,
      theme: { preset: 'graphite', accent: '#27272a', neutralTone: 'cool' },
      ai: { baseUrl: 'https://ai.example/v1', model: 'small-model' },
    });
    expect(response.status).toBe(200);

    const settings = await getSettings();
    expect(settings.autoLookupEnabled).toBe(false);
    expect(settings.historyEnabled).toBe(false);
    expect(settings.theme).toEqual({ preset: 'graphite', accent: '#27272a', neutralTone: 'cool' });
    expect(settings.ai).toMatchObject({ baseUrl: 'https://ai.example/v1', model: 'small-model' });
  });

  it('never returns an API key in full', async () => {
    const secret = 'sk-live-super-secret-9876';
    const response = await patch({ ai: { apiKey: secret } });
    const body = await response.text();

    expect(response.status).toBe(200);
    expect(body).not.toContain(secret);
    const settings = JSON.parse(body) as Settings;
    expect(settings.ai.hasApiKey).toBe(true);
    expect(settings.ai.apiKeyHint).toBe('9876');
    expect(settings.ai).not.toHaveProperty('apiKey');
  });

  it('masks provider credentials and allows disabling/ordering providers', async () => {
    const response = await patch({
      providers: [{ providerId: 'musicbrainz', enabled: false, order: 5, credentials: 'abcd-wxyz' }],
    });
    const body = await response.text();
    expect(body).not.toContain('abcd-wxyz');
    const settings = JSON.parse(body) as Settings;
    const provider = settings.providers.find((entry) => entry.providerId === 'musicbrainz');
    expect(provider).toMatchObject({ enabled: false, order: 5, hasSecret: true, secretHint: 'wxyz' });
  });

  it('clears a secret with null', async () => {
    await patch({ ai: { apiKey: 'sk-123456789' } });
    await patch({ ai: { apiKey: null } });
    const settings = await getSettings();
    expect(settings.ai.hasApiKey).toBe(false);
    expect(settings.ai.apiKeyHint).toBeNull();
  });

  it('rejects an invalid accent with field errors', async () => {
    const response = await patch({ theme: { accent: 'red' } });
    expect(response.status).toBe(400);
    const body = (await response.json()) as { error: { code: string; fields: Record<string, string> } };
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.fields['theme.accent']).toBeTruthy();
  });

  it('keeps musicDir read-only', async () => {
    await patch({ musicDir: '/somewhere/else' });
    expect((await getSettings()).musicDir).toBe(music.root);
  });
});

describe('rescan endpoints', () => {
  it('starts a scan, reports progress and a last-scan timestamp', async () => {
    const start = await app.request('/api/settings/rescan', { method: 'POST' });
    expect(start.status).toBe(202);
    expect(((await start.json()) as RescanStatus).running).toBe(true);

    await libraryIndex.runScan();

    const statusResponse = await app.request('/api/settings/rescan/status');
    const status = (await statusResponse.json()) as RescanStatus;
    expect(status.running).toBe(false);
    expect(status.lastScanAt).toBe('2026-12-05T12:00:00.000Z');
  });

  it('scans the real folder through the default index when triggered', async () => {
    mkdirSync(path.join(music.root, 'Rock'), { recursive: true });
    music.copyFixture('tagged.mp3', 'Rock/Song.mp3');
    const realIndex = createLibraryIndex({ db: connection.db, musicDir: music.root });
    const realApp = createApp({ db: connection.db, musicDir: music.root, libraryIndex: realIndex });

    await realApp.request('/api/settings/rescan', { method: 'POST' });
    await realIndex.runScan();

    const statsResponse = await realApp.request('/api/library/stats');
    const stats = (await statsResponse.json()) as LibraryStats;
    expect(stats.tracks).toBe(1);
    expect(stats.folders).toBe(2); // root + Rock
    expect(stats.totalBytes).toBeGreaterThan(0);
  });
});

describe('GET /api/library/stats', () => {
  it('counts tracks, folders, duration and bytes', async () => {
    insertTrack({ path: 'Rock/Song.mp3', durationMs: 200_000, size: 1_000 });
    insertTrack({ path: 'Rock/Song 2.mp3', durationMs: 100_000, size: 2_000, contentHash: 'h2' });
    insertTrack({ path: 'Jazz/Other.mp3', durationMs: 300_000, size: 3_000, contentHash: 'h3' });

    const response = await app.request('/api/library/stats');
    const stats = (await response.json()) as LibraryStats;
    expect(stats).toMatchObject({ tracks: 3, folders: 3, totalDurationMs: 600_000, totalBytes: 6_000 });
    expect(stats.lastScanAt).toBeNull();
  });
});
