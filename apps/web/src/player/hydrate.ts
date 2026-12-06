import type { PersistedQueue, PersistedTrack } from './device-state.ts';
import type { QueueSnapshot, QueueTrack } from './queue-store.ts';

/**
 * Moving the queue between the live store and this device's localStorage
 * (FR-046). Positions are saved as-is; the bar restores them paused, so the
 * ±2 s fidelity comes from the exact millisecond value, not from a gesture.
 */

export type RestoredQueue = { tracks: QueueTrack[]; currentIndex: number };

export function persistedQueueOf(snapshot: QueueSnapshot): PersistedQueue {
  const tracks: PersistedTrack[] = snapshot.entries.map(({ track }) => ({
    id: track.id,
    path: track.path,
    title: track.title,
    artist: track.artist ?? null,
    album: track.album ?? null,
    durationMs: track.durationMs,
  }));

  return {
    trackIds: snapshot.entries.map(({ track }) => track.id),
    // The shuffled order is saved separately so turning shuffle off after a
    // reload still restores the original list (FR-042).
    shuffledTrackIds: snapshot.shuffle ? snapshot.order.map(({ track }) => track.id) : null,
    currentTrackId: snapshot.current?.track.id ?? null,
    // Index in the ORIGINAL entries order: that is the order restoreQueue gets.
    currentIndex: snapshot.current
      ? snapshot.entries.findIndex((entry) => entry.uid === snapshot.current?.uid)
      : null,
    tracks,
  };
}

/** Null when the blob predates track details or the queue is empty. */
export function restoreQueue(persisted: PersistedQueue | null | undefined): RestoredQueue | null {
  if (!persisted?.tracks || persisted.tracks.length === 0) return null;

  const tracks: QueueTrack[] = persisted.tracks.map((track) => ({ ...track }));
  const byId =
    persisted.currentTrackId === null
      ? 0
      : tracks.findIndex((track) => track.id === persisted.currentTrackId);
  const savedIndex =
    typeof persisted.currentIndex === 'number' && Number.isInteger(persisted.currentIndex)
      ? persisted.currentIndex
      : byId;

  return {
    tracks,
    currentIndex: Math.min(Math.max(savedIndex, 0), tracks.length - 1),
  };
}
