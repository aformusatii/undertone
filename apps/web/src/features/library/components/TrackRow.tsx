import type { Track } from '@app/shared';
import { MoreHorizontal } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { writeDraggedPaths } from '@/features/files/drag.ts';
import { requestAddToPlaylist } from '@/features/playlists/add-to-playlist.ts';
import { addTracksToQueue, playNextTracks } from '@/player/use-play-track.ts';
import { type LibraryColumnId, libraryColumn, type QuickFilterField } from '../columns.ts';

/**
 * Library rows (US5 acceptance 1/3/6). Cells are plain text; a value in an
 * Artist/Album/Genre cell is a button that sets that quick filter. A track with
 * no tags shows the file name as Title and leaves the other cells blank — no
 * placeholder artwork is ever inserted (constitution II, T088).
 */

const EMPTY = '';

function CellValue({
  track,
  columnId,
  onFilter,
}: {
  track: Track;
  columnId: LibraryColumnId;
  onFilter: (field: QuickFilterField, value: string) => void;
}) {
  const column = libraryColumn(columnId);
  const value = column.value(track);
  if (value === EMPTY) return null;
  if (column.quickFilter === undefined) return <>{value}</>;
  return (
    <button
      type="button"
      aria-label={`Filter by ${column.quickFilter} ${value}`}
      onClick={(event) => {
        event.stopPropagation();
        onFilter(column.quickFilter as QuickFilterField, value);
      }}
      className="max-w-full truncate rounded-sm text-left hover:text-brand hover:underline"
    >
      {value}
    </button>
  );
}

function RowActions({ track, onProperties }: { track: Track; onProperties: (trackId: number) => void }) {
  const itemClass =
    'cursor-pointer rounded px-2 py-1.5 text-[13px] outline-none data-[highlighted]:bg-selection';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${track.title}`}
          onClick={(event) => event.stopPropagation()}
          className="inline-flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
        >
          <MoreHorizontal className="size-4" aria-hidden="true" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-44 rounded-md border border-border bg-surface p-1 text-text shadow-lg"
        >
          <DropdownMenu.Item className={itemClass} onSelect={() => playNextTracks([track])}>
            Play next
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => addTracksToQueue([track])}>
            Add to queue
          </DropdownMenu.Item>
          <DropdownMenu.Item
            className={itemClass}
            onSelect={() => requestAddToPlaylist({ trackIds: [track.id], label: 'the Library' })}
          >
            Add to playlist
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => onProperties(track.id)}>
            Properties
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export function LibraryTableRow({
  track,
  index,
  columns,
  isCurrent,
  onPlay,
  onFilter,
  onProperties,
}: {
  track: Track;
  index: number;
  columns: LibraryColumnId[];
  isCurrent: boolean;
  onPlay: (index: number) => void;
  onFilter: (field: QuickFilterField, value: string) => void;
  onProperties: (trackId: number) => void;
}) {
  return (
    <tr
      data-testid="track-row"
      aria-current={isCurrent ? 'true' : undefined}
      data-playing={isCurrent}
      tabIndex={0}
      draggable
      onDragStart={(event) => writeDraggedPaths(event, [track.path], [track.id])}
      onDoubleClick={() => onPlay(index)}
      onKeyDown={(event) => {
        if (event.altKey && event.key === 'Enter') {
          event.preventDefault();
          onProperties(track.id);
          return;
        }
        if (event.key !== 'Enter') return;
        event.preventDefault();
        onPlay(index);
      }}
      className={
        isCurrent
          ? 'border-b border-border last:border-0'
          : 'border-b border-border last:border-0 hover:bg-selection/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand'
      }
    >
      {columns.map((columnId) => (
        <td
          key={columnId}
          data-column-id={columnId}
          className={
            libraryColumn(columnId).numeric
              ? 'truncate px-3 py-1.5 text-right text-[13px] tabular-nums text-text-muted'
              : columnId === 'title'
                ? `truncate px-3 py-1.5 text-[13px] font-medium${isCurrent ? ' font-semibold text-brand' : ''}`
                : 'truncate px-3 py-1.5 text-[13px] text-text-muted'
          }
        >
          <CellValue track={track} columnId={columnId} onFilter={onFilter} />
        </td>
      ))}
      <td className="px-1">
        <RowActions track={track} onProperties={onProperties} />
      </td>
    </tr>
  );
}

/**
 * Phone rows collapse to two lines (ux.md §2): Title, then Artist · Album ·
 * Duration. Column choice is a desktop concern; this row always shows the six
 * default values that matter most on a small screen.
 */
export function LibraryListRow({
  track,
  index,
  isCurrent,
  onPlay,
  onFilter,
  onProperties,
}: {
  track: Track;
  index: number;
  isCurrent: boolean;
  onPlay: (index: number) => void;
  onFilter: (field: QuickFilterField, value: string) => void;
  onProperties: (trackId: number) => void;
}) {
  return (
    <li
      data-testid="track-row"
      aria-current={isCurrent ? 'true' : undefined}
      data-playing={isCurrent}
      draggable
      onDragStart={(event) => writeDraggedPaths(event, [track.path], [track.id])}
      className="flex min-h-14 flex-col justify-center gap-0.5 px-2 py-1"
    >
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onPlay(index)}
          className={`min-w-0 flex-1 truncate py-1 text-left text-[15px] font-medium${isCurrent ? ' font-semibold text-brand' : ''}`}
        >
          {track.title}
        </button>
        <span className="text-[13px] tabular-nums text-text-muted">
          {libraryColumn('duration').value(track)}
        </span>
        <RowActions track={track} onProperties={onProperties} />
      </div>
      <div className="flex min-w-0 items-center gap-1 pl-1 text-[13px] text-text-muted">
        {track.artist ? (
          <button
            type="button"
            aria-label={`Filter by artist ${track.artist}`}
            onClick={() => onFilter('artist', track.artist ?? '')}
            className="max-w-40 truncate hover:text-brand hover:underline"
          >
            {track.artist}
          </button>
        ) : null}
        {track.artist && track.album ? <span aria-hidden="true">·</span> : null}
        {track.album ? (
          <button
            type="button"
            aria-label={`Filter by album ${track.album}`}
            onClick={() => onFilter('album', track.album ?? '')}
            className="max-w-40 truncate hover:text-brand hover:underline"
          >
            {track.album}
          </button>
        ) : null}
        {track.genre ? (
          <>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              aria-label={`Filter by genre ${track.genre}`}
              onClick={() => onFilter('genre', track.genre ?? '')}
              className="max-w-28 truncate hover:text-brand hover:underline"
            >
              {track.genre}
            </button>
          </>
        ) : null}
      </div>
    </li>
  );
}
