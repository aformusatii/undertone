import type { Track } from '@app/shared';
import { formatTime } from '@/player/audio-engine.ts';

/**
 * The shared folder-view columns (T044, US5 will reuse them in the library).
 * Text only, tabular durations, truncation handled by the cells.
 */

export const FOLDER_COLUMN_LABELS = ['Title', 'Artist', 'Album', 'Year', 'Genre', 'Time'] as const;

export function TrackColumnHeaders() {
  return (
    <>
      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted">
        Title
      </th>
      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted">
        Artist
      </th>
      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted">
        Album
      </th>
      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted">
        Year
      </th>
      <th className="px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted">
        Genre
      </th>
      <th className="px-3 py-2 text-right text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted">
        Time
      </th>
    </>
  );
}

export function TrackColumnCells({ track }: { track: Track }) {
  return (
    <>
      <td className="max-w-[280px] truncate px-3 py-1.5 font-medium">{track.title}</td>
      <td className="max-w-[180px] truncate px-3 py-1.5 text-text-muted">{track.artist ?? ''}</td>
      <td className="max-w-[180px] truncate px-3 py-1.5 text-text-muted">{track.album ?? ''}</td>
      <td className="px-3 py-1.5 tabular-nums text-text-muted">{track.year ?? ''}</td>
      <td className="max-w-[140px] truncate px-3 py-1.5 text-text-muted">{track.genre ?? ''}</td>
      <td className="px-3 py-1.5 text-right tabular-nums text-text-muted">{formatTime(track.durationMs)}</td>
    </>
  );
}
