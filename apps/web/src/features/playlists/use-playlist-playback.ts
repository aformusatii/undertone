import type { Playlist } from '@app/shared';
import { useCallback } from 'react';
import { queueStore } from '@/player/queue.ts';
import { usePlayTrack } from '@/player/use-play-track.ts';

/** Playlist entries that can actually play, in display order (US6 acceptance 5/7). */
export function availableTracks(playlist: Playlist | undefined) {
  if (playlist === undefined) return [];
  return playlist.entries.flatMap((entry) => (entry.track === null ? [] : [entry.track]));
}

/**
 * Play all / shuffle / play from any row. The queue is built from the available
 * entries only, so "next" naturally skips unavailable tracks. Every list in the
 * app (folder, library, search, playlist) plays through the same US1 hook.
 */
export function usePlaylistPlayback(playlist: Playlist | undefined) {
  const playTrack = usePlayTrack();
  const tracks = availableTracks(playlist);

  const playAll = useCallback(() => {
    if (tracks.length > 0) playTrack(tracks, 0);
  }, [playTrack, tracks]);

  const shuffleAll = useCallback(() => {
    if (tracks.length === 0) return;
    queueStore.setShuffle(true);
    playTrack(tracks, 0);
  }, [playTrack, tracks]);

  const playFrom = useCallback(
    (entryId: number) => {
      if (playlist === undefined) return;
      const entry = playlist.entries.find((item) => item.id === entryId);
      if (entry?.track == null) return;
      const index = tracks.findIndex((track) => track.id === entry.track?.id);
      if (index >= 0) playTrack(tracks, index);
    },
    [playTrack, playlist, tracks],
  );

  return { playAll, shuffleAll, playFrom };
}

/** Total playlist length: seconds, minutes or hours, never a wall of digits. */
export function formatDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  if (hours > 0)
    return `${hours}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
