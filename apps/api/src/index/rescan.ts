import type { RescanStatus } from '@app/shared';
import type { Db } from '../db/client.ts';
import { logServerError } from '../lib/errors.ts';
import { type ScanSummary, scanLibrary } from './scanner.ts';

/**
 * Owns library scanning (FR-012, research.md §3):
 * - one startup/manual scan, with progress and a last-scan timestamp;
 * - a periodic reconcile scan (default every 60 s) as the backstop for
 *   unreliable watchers (network mounts, missed events);
 * - a single-flight guard, so overlapping triggers never scan twice.
 */

export type ScanRunner = (options: {
  db: Db;
  musicDir: string;
  onProgress?: (progress: { done: number; total: number }) => void;
}) => Promise<ScanSummary>;

export type LibraryIndex = {
  /** Current/last status for GET /api/settings/rescan/status. */
  status(): RescanStatus;
  /** Starts a scan if none is running; returns the status immediately (202). */
  trigger(): RescanStatus;
  /** Runs (or joins) a scan and resolves with its summary. */
  runScan(): Promise<ScanSummary>;
  startPeriodic(): void;
  stopPeriodic(): void;
};

export type LibraryIndexOptions = {
  db: Db;
  musicDir: string;
  intervalMs?: number;
  now?: () => Date;
  runScan?: ScanRunner;
  onError?: (error: unknown) => void;
};

export const DEFAULT_RESCAN_INTERVAL_MS = 60_000;

export function createLibraryIndex(options: LibraryIndexOptions): LibraryIndex {
  const { db, musicDir } = options;
  const now = options.now ?? (() => new Date());
  const runScanDefault: ScanRunner = (scanOptions) =>
    scanLibrary({ db: scanOptions.db, musicDir: scanOptions.musicDir, onProgress: scanOptions.onProgress });
  const performScan = options.runScan ?? runScanDefault;
  const onError = options.onError ?? ((error: unknown) => logServerError('rescan', error));

  let state: RescanStatus = {
    running: false,
    lastScanAt: null,
    added: 0,
    removed: 0,
    updated: 0,
  };
  let current: Promise<ScanSummary> | null = null;
  let timer: ReturnType<typeof setInterval> | undefined;

  function status(): RescanStatus {
    return { ...state };
  }

  function runScan(): Promise<ScanSummary> {
    if (current) return current;

    state = { ...state, running: true, progress: 0, added: 0, removed: 0, updated: 0 };

    current = performScan({
      db,
      musicDir,
      onProgress: ({ done, total }) => {
        state = { ...state, progress: total === 0 ? 1 : done / total };
      },
    })
      .then((summary) => {
        state = {
          running: false,
          lastScanAt: now().toISOString(),
          added: summary.added,
          removed: summary.removed,
          updated: summary.updated,
        };
        return summary;
      })
      .catch((error: unknown) => {
        state = { ...state, running: false, progress: undefined };
        onError(error);
        throw error;
      })
      .finally(() => {
        current = null;
      });

    return current;
  }

  return {
    status,
    trigger() {
      if (!current) void runScan().catch(() => {});
      return status();
    },
    runScan,
    startPeriodic() {
      if (timer !== undefined) return;
      // The first scan is triggered explicitly at startup; the interval is the
      // backstop afterwards. unref keeps tests and scripts from hanging.
      timer = setInterval(() => {
        void runScan().catch(() => {});
      }, options.intervalMs ?? DEFAULT_RESCAN_INTERVAL_MS);
      timer.unref?.();
    },
    stopPeriodic() {
      if (timer === undefined) return;
      clearInterval(timer);
      timer = undefined;
    },
  };
}
