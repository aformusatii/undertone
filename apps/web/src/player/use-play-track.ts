import type { Track } from '@app/shared';
import { useCallback } from 'react';
import { queueStore } from './queue.ts';
import type { QueueTrack } from './queue-store.ts';

/**
 * Starting playback from a list (FR-041, acceptance 2): the clicked track
 * becomes current and the rest of the DISPLAYED list becomes the queue, in
 * displayed order. Every list (folder now, library/playlist later) uses this.
 */

export function toQueueTrack(track: Track): QueueTrack {
  return {
    id: track.id,
    path: track.path,
    title: track.title,
    artist: track.artist ?? null,
    album: track.album ?? null,
    durationMs: track.durationMs,
  };
}

export function usePlayTrack() {
  return useCallback((tracks: Track[], startIndex: number) => {
    const queued = tracks.map(toQueueTrack);
    if (queued.length === 0) return;
    queueStore.setQueue(queued, startIndex);
  }, []);
}

export function playNextTracks(tracks: Track[]): void {
  if (tracks.length === 0) return;
  queueStore.addNext(tracks.map(toQueueTrack));
}

export function addTracksToQueue(tracks: Track[]): void {
  if (tracks.length === 0) return;
  queueStore.addToQueue(tracks.map(toQueueTrack));
}
