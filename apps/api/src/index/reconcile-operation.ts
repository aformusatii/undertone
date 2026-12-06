import path from 'node:path';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { tracks } from '../db/schema.ts';
import { markPlaylistEntriesUnavailable } from './playlist-availability.ts';

/**
 * Post-operation reconciliation (T060, data-model.md §1/§4). An in-app rename
 * or move keeps the Track.id, so playlists, metadata overrides and history stay
 * attached; only `path`/`name` change. A delete removes the Track (TrackField
 * edits cascade) and turns its playlist entries Unavailable instead of losing
 * them, so a returning file can recover.
 *
 * Callers suppress the folder watcher around the file operation: the app knows
 * the outcome and reconciles here, and stale watcher events must not race it.
 */

function isInside(candidate: string, parent: string): boolean {
  return candidate === parent || candidate.startsWith(`${parent}/`);
}

/** Updates the index rows for a renamed/moved file or folder (same ids). */
export function reconcileMoved(db: Db, oldPath: string, newPath: string): void {
  const rows = db
    .select()
    .from(tracks)
    .all()
    .filter((row) => isInside(row.path, oldPath));

  for (const row of rows) {
    const relativeSuffix = row.path.slice(oldPath.length); // '' or '/child/...'
    const nextPath = `${newPath}${relativeSuffix}`;
    db.update(tracks)
      .set({ path: nextPath, name: path.posix.basename(nextPath) })
      .where(eq(tracks.id, row.id))
      .run();
  }
}

/** Removes the index rows under the deleted paths and marks playlist entries. */
export function reconcileDeleted(db: Db, deletedPaths: string[]): void {
  if (deletedPaths.length === 0) return;
  const rows = db
    .select()
    .from(tracks)
    .all()
    .filter((row) => deletedPaths.some((deleted) => isInside(row.path, deleted)));

  for (const row of rows) {
    // Playlist entries deliberately have no FK, so remember how to recognise
    // the file if it returns and mark them before the Track row (and its
    // metadata overrides) disappears.
    markPlaylistEntriesUnavailable(db, [row]);
    db.delete(tracks).where(eq(tracks.id, row.id)).run();
  }
}
