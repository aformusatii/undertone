import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { playlistEntries, tracks } from '../db/schema.ts';

/**
 * Playlist availability (US6 acceptance 7, data-model.md §4).
 *
 * A Track row disappears when its file is deleted, but the playlist entry must
 * survive so it can show as "Unavailable" and recover if the same file comes
 * back. Because the Track row (and therefore its fingerprint) is gone, the
 * entry itself keeps the fingerprint and last path of the file it pointed at.
 *
 * Recovery is a content match first (the owner may have moved the returning
 * file) and the old path second. It runs after every indexing pass, so a file
 * copied back by an external tool reappears as available without a manual
 * action.
 */

type RemovedTrack = { id: number; contentHash: string; path: string };

/** Snapshots the recovery keys and flags every entry that pointed at a track. */
export function markPlaylistEntriesUnavailable(db: Db, removed: RemovedTrack[]): void {
  for (const track of removed) {
    db.update(playlistEntries)
      .set({ unavailable: true, recoveryHash: track.contentHash, recoveryPath: track.path })
      .where(eq(playlistEntries.trackId, track.id))
      .run();
  }
}

/** Re-binds unavailable entries to a present track with the same content. */
export function recoverPlaylistEntries(db: Db): number {
  const pending = db
    .select()
    .from(playlistEntries)
    .where(eq(playlistEntries.unavailable, true))
    .all()
    .filter((entry) => entry.recoveryHash !== null || entry.recoveryPath !== null);

  let recovered = 0;
  for (const entry of pending) {
    // Path first: when several files share the same content (a duplicated
    // track), the returning file's old path is the precise identity. Content
    // is the fallback for a file that came back under a new name.
    const byPath =
      entry.recoveryPath === null
        ? undefined
        : db.select().from(tracks).where(eq(tracks.path, entry.recoveryPath)).get();
    const byContent =
      entry.recoveryHash === null
        ? undefined
        : db.select().from(tracks).where(eq(tracks.contentHash, entry.recoveryHash)).get();
    const match = byPath ?? byContent;
    if (!match) continue;

    db.update(playlistEntries)
      .set({ trackId: match.id, unavailable: false, recoveryHash: null, recoveryPath: null })
      .where(eq(playlistEntries.id, entry.id))
      .run();
    recovered++;
  }
  return recovered;
}
