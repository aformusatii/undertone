import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DatabaseConnection } from '../db/client.ts';
import { createTestDatabase } from '../test-support/db.ts';
import { createTempMusicDir, type TempMusicDir } from '../test-support/music-dir.ts';
import { createLibraryIndex } from './rescan.ts';
import type { ScanSummary } from './scanner.ts';

let music: TempMusicDir;
let connection: DatabaseConnection;

beforeEach(() => {
  music = createTempMusicDir();
  connection = createTestDatabase();
});

afterEach(() => {
  connection.sqlite.close();
  music.cleanup();
  vi.useRealTimers();
});

const emptySummary: ScanSummary = { added: 0, moved: 0, removed: 0, updated: 0, total: 0 };

describe('library index rescan', () => {
  it('reports progress, counts and lastScanAt around a manual scan', async () => {
    music.copyFixture('tagged.mp3', 'One.mp3');
    music.copyFixture('tagged.mp3', 'Two.mp3');

    const index = createLibraryIndex({
      db: connection.db,
      musicDir: music.root,
      now: () => new Date('2026-12-05T12:00:00.000Z'),
    });
    expect(index.status()).toMatchObject({ running: false, lastScanAt: null, added: 0 });

    const initial = index.trigger();
    expect(initial.running).toBe(true);

    const summary = await index.runScan();
    expect(summary).toMatchObject({ added: 2, total: 2 });
    expect(index.status()).toMatchObject({
      running: false,
      lastScanAt: '2026-12-05T12:00:00.000Z',
      added: 2,
    });
  });

  it('is single-flight: overlapping triggers share one scan', async () => {
    let calls = 0;
    let release: (() => void) | undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const index = createLibraryIndex({
      db: connection.db,
      musicDir: music.root,
      runScan: async () => {
        calls++;
        await gate;
        return emptySummary;
      },
    });

    const first = index.runScan();
    const second = index.runScan();
    expect(index.status().running).toBe(true);
    expect(second).toBe(first);

    release?.();
    await Promise.all([first, second]);
    expect(calls).toBe(1);
    expect(index.status().running).toBe(false);
  });

  it('runs on the periodic interval', async () => {
    vi.useFakeTimers();
    let calls = 0;
    const index = createLibraryIndex({
      db: connection.db,
      musicDir: music.root,
      intervalMs: 1_000,
      runScan: async () => {
        calls++;
        return emptySummary;
      },
    });

    index.startPeriodic();
    await vi.advanceTimersByTimeAsync(3_100);
    expect(calls).toBe(3);
    index.stopPeriodic();
    await vi.advanceTimersByTimeAsync(2_000);
    expect(calls).toBe(3);
  });

  it('stops being "running" when a scan fails', async () => {
    const index = createLibraryIndex({
      db: connection.db,
      musicDir: music.root,
      runScan: async () => {
        throw new Error('disk on fire');
      },
      onError: () => {},
    });

    await expect(index.runScan()).rejects.toThrow('disk on fire');
    expect(index.status().running).toBe(false);
  });
});
