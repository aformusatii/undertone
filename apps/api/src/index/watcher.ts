import path from 'node:path';
import { type FSWatcher, watch } from 'chokidar';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { tracks } from '../db/schema.ts';
import { markPlaylistEntriesUnavailable, recoverPlaylistEntries } from './playlist-availability.ts';
import { indexFile, type RestoreInfo } from './scanner.ts';
import { isSupportedAudioFile } from './tag-reader.ts';

/**
 * Fast layer over the periodic scan (FR-012, research.md §3): chokidar reports
 * external add/change/unlink events, debounced into small batches. A rename is
 * an unlink+add; the removed row's id is kept in a short-lived map so the new
 * path reuses it (playlists and metadata edits survive an external rename).
 *
 * In-app operations call `suppress()` while they change files: the app already
 * knows the outcome and will reconcile explicitly, so watcher events must not
 * race it.
 */

export type LibraryWatcher = {
  /** True while an in-app operation owns the folder. */
  isSuppressed(): boolean;
  /** Runs `operation` with watcher events ignored (plus a small settle window). */
  suppress<T>(operation: () => Promise<T> | T): Promise<T>;
  /** Resolves when the initial folder scan is done (tests). */
  ready(): Promise<void>;
  /** Resolves when the current debounce batch has been processed (tests). */
  whenIdle(): Promise<void>;
  close(): Promise<void>;
};

export type WatcherOptions = {
  db: Db;
  musicDir: string;
  debounceMs?: number;
  /** Ignore events for this long after a suppressed operation finishes. */
  settleMs?: number;
  /** How long a removed track id stays reusable for a rename. */
  restoreTtlMs?: number;
  /** Called after a file is newly indexed (US7 automatic lookup hook). */
  onIndexed?: (trackId: number) => void;
  onError?: (error: unknown) => void;
};

type RemovedSnapshot = RestoreInfo & { contentHash: string; expiresAt: number };

const IGNORED = /(^|[\\/])\.[^\\/]+/; // dot-files and dot-folders

export function createLibraryWatcher(options: WatcherOptions): LibraryWatcher {
  const { db, musicDir } = options;
  const debounceMs = options.debounceMs ?? 500;
  const settleMs = options.settleMs ?? 1_000;
  const restoreTtlMs = options.restoreTtlMs ?? 15_000;
  const onError = options.onError ?? (() => {});

  let suppressedDepth = 0;
  let suppressedUntil = 0;
  const pendingUpserts = new Set<string>();
  const pendingRemovals = new Set<string>();
  const removed = new Map<string, RemovedSnapshot>();

  let flushTimer: ReturnType<typeof setTimeout> | undefined;
  let processing: Promise<void> = Promise.resolve();

  const watcher: FSWatcher = watch(musicDir, {
    ignoreInitial: true,
    ignored: (watchedPath: string) => IGNORED.test(watchedPath),
    awaitWriteFinish: { stabilityThreshold: 200, pollInterval: 50 },
    // The music folder can be large; watching every file is what chokidar does,
    // but we only react to supported extensions below.
  });

  const isSuppressed = () => suppressedDepth > 0 || Date.now() < suppressedUntil;

  function relativeOf(absolute: string): string | null {
    const relative = path.relative(musicDir, absolute);
    if (relative === '' || relative.startsWith('..') || path.isAbsolute(relative)) return null;
    return relative.split(path.sep).join('/');
  }

  function pruneRemoved(): void {
    const now = Date.now();
    for (const [hash, snapshot] of removed) {
      if (snapshot.expiresAt <= now) removed.delete(hash);
    }
  }

  function takeRestore(hash: string): RestoreInfo | null {
    pruneRemoved();
    const snapshot = removed.get(hash);
    if (!snapshot) return null;
    removed.delete(hash);
    return {
      id: snapshot.id,
      addedAt: snapshot.addedAt,
      playCount: snapshot.playCount,
      lastPlayedAt: snapshot.lastPlayedAt,
    };
  }

  function removeTrack(relativePath: string): void {
    const row = db.select().from(tracks).where(eq(tracks.path, relativePath)).get();
    if (!row) return;

    removed.set(row.contentHash, {
      id: row.id,
      contentHash: row.contentHash,
      addedAt: row.addedAt,
      playCount: row.playCount,
      lastPlayedAt: row.lastPlayedAt,
      expiresAt: Date.now() + restoreTtlMs,
    });

    // Remember the fingerprint/path before the Track row goes, so a later copy
    // of the same file recovers the entries (US6 acceptance 7).
    markPlaylistEntriesUnavailable(db, [row]);
    db.delete(tracks).where(eq(tracks.id, row.id)).run();
  }

  async function processBatch(): Promise<void> {
    if (isSuppressed()) {
      pendingUpserts.clear();
      pendingRemovals.clear();
      return;
    }

    const upserts = [...pendingUpserts];
    const removals = [...pendingRemovals];
    pendingUpserts.clear();
    pendingRemovals.clear();

    // Removals first: a rename's new path then reuses the removed row's id.
    for (const relativePath of removals) {
      if (isSuppressed()) break;
      try {
        removeTrack(relativePath);
      } catch (error) {
        onError(error);
      }
    }

    for (const relativePath of upserts) {
      if (isSuppressed()) break;
      if (!isSupportedAudioFile(relativePath)) continue;
      try {
        const result = await indexFile(db, musicDir, relativePath, { restoreByHash: takeRestore });
        recoverPlaylistEntries(db);
        if (result.status === 'added' && result.trackId !== null) {
          // Fire-and-forget: automatic lookup is best-effort and must never
          // delay or fail indexing.
          options.onIndexed?.(result.trackId);
        }
      } catch (error) {
        // A file that vanished between the event and the read is not an error.
        onError(error);
      }
    }
  }

  function schedule(): void {
    if (flushTimer !== undefined) return;
    flushTimer = setTimeout(() => {
      flushTimer = undefined;
      processing = processing.then(processBatch).catch(onError);
    }, debounceMs);
    flushTimer.unref?.();
  }

  function onUpsert(absolutePath: string): void {
    if (isSuppressed()) return;
    const relative = relativeOf(absolutePath);
    if (relative === null || !isSupportedAudioFile(relative)) return;
    pendingRemovals.delete(relative);
    pendingUpserts.add(relative);
    schedule();
  }

  function onRemove(absolutePath: string): void {
    if (isSuppressed()) return;
    const relative = relativeOf(absolutePath);
    if (relative === null || !isSupportedAudioFile(relative)) return;
    pendingUpserts.delete(relative);
    pendingRemovals.add(relative);
    schedule();
  }

  watcher.on('add', onUpsert);
  watcher.on('change', onUpsert);
  watcher.on('unlink', onRemove);
  watcher.on('error', onError);

  const ready = new Promise<void>((resolve) => {
    watcher.once('ready', () => resolve());
  });

  return {
    isSuppressed,
    ready: () => ready,
    async suppress(operation) {
      suppressedDepth++;
      try {
        return await operation();
      } finally {
        suppressedDepth--;
        if (suppressedDepth === 0) {
          suppressedUntil = Date.now() + settleMs;
          // Events queued during the operation are stale by definition.
          pendingUpserts.clear();
          pendingRemovals.clear();
        }
      }
    },
    async whenIdle() {
      if (flushTimer !== undefined) {
        clearTimeout(flushTimer);
        flushTimer = undefined;
        processing = processing.then(processBatch).catch(onError);
      }
      await processing;
    },
    async close() {
      if (flushTimer !== undefined) clearTimeout(flushTimer);
      await watcher.close();
      await processing;
    },
  };
}
