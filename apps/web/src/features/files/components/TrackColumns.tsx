import type { Track } from '@app/shared';
import { type LibraryColumnId, libraryColumn } from '@/features/library/columns.ts';

/**
 * The folder view's metadata columns (T044). They come from the SAME catalogue
 * and the same per-device column preferences as the Library table (US5
 * acceptance 5, T087), so both views always show the same information.
 */

export function TrackColumnHeaders({ columns }: { columns: LibraryColumnId[] }) {
  return (
    <>
      {columns.map((id) => {
        const column = libraryColumn(id);
        return (
          <th
            key={id}
            data-column-id={id}
            scope="col"
            className={
              column.numeric
                ? 'px-3 py-2 text-right text-[11px] font-semibold tracking-[0.04em] uppercase text-text-muted'
                : 'px-3 py-2 text-left text-[11px] font-semibold tracking-[0.04em] uppercase text-text-muted'
            }
          >
            {column.label}
          </th>
        );
      })}
    </>
  );
}

export function TrackColumnCells({
  track,
  columns,
  current = false,
}: {
  track: Track;
  columns: LibraryColumnId[];
  /** The playing track: accent title, so it never looks "selected" (US1#11). */
  current?: boolean;
}) {
  return (
    <>
      {columns.map((id) => {
        const column = libraryColumn(id);
        const value = column.value(track);
        return (
          <td
            key={id}
            data-column-id={id}
            className={
              column.numeric
                ? 'truncate px-3 py-1.5 text-right tabular-nums text-text-muted'
                : id === 'title'
                  ? `max-w-[280px] truncate px-3 py-1.5 font-medium${current ? ' font-semibold text-brand' : ''}`
                  : 'max-w-[180px] truncate px-3 py-1.5 text-text-muted'
            }
          >
            {value}
          </td>
        );
      })}
    </>
  );
}
