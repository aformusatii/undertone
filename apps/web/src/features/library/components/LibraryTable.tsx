import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import { useRef } from 'react';
import { cn } from '@/lib/utils.ts';
import { type LibraryColumnId, libraryColumn, type QuickFilterField } from '../columns.ts';
import type { LibraryTableInstance } from '../use-library-table.ts';
import { LibraryTableRow } from './TrackRow.tsx';

/**
 * The desktop/tablet library table (acceptance 1/2). Headers are real buttons
 * inside `<th aria-sort>`; widths are draggable with the mouse and adjustable
 * with the arrow keys on a focusable separator, so resizing never needs a
 * pointer (constitution "Accessibility"). The widths are stored as pixels and
 * applied as percentages, so the table always fits its container.
 */

function ResizeHandle({
  id,
  width,
  onResize,
}: {
  id: LibraryColumnId;
  width: number;
  onResize: (width: number) => void;
}) {
  const start = useRef<{ x: number; width: number } | null>(null);
  const label = libraryColumn(id).label;
  const clamp = (value: number) => Math.min(640, Math.max(64, Math.round(value)));

  return (
    // biome-ignore lint/a11y/useSemanticElements: a table column separator is a window splitter, not an <hr>.
    <span
      role="separator"
      aria-label={`Resize ${label} column`}
      aria-orientation="vertical"
      aria-valuemin={64}
      aria-valuemax={640}
      aria-valuenow={width}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'ArrowRight') {
          event.preventDefault();
          onResize(clamp(width + 16));
        } else if (event.key === 'ArrowLeft') {
          event.preventDefault();
          onResize(clamp(width - 16));
        }
      }}
      onPointerDown={(event) => {
        event.currentTarget.setPointerCapture?.(event.pointerId);
        start.current = { x: event.clientX, width };
      }}
      onPointerMove={(event) => {
        if (start.current === null) return;
        event.preventDefault();
        onResize(clamp(start.current.width + (event.clientX - start.current.x)));
      }}
      onPointerUp={() => {
        start.current = null;
      }}
      onPointerCancel={() => {
        start.current = null;
      }}
      onDoubleClick={() => onResize(libraryColumn(id).defaultWidth)}
      className="absolute top-0 right-0 z-10 h-full w-1.5 cursor-col-resize touch-none bg-transparent hover:bg-brand/40 focus-visible:bg-brand focus-visible:outline-none"
    />
  );
}

export function LibraryTable({
  table,
  columns,
  widthOf,
  onResize,
  currentId,
  onPlay,
  onFilter,
  onProperties,
}: {
  table: LibraryTableInstance;
  columns: LibraryColumnId[];
  widthOf: (id: LibraryColumnId) => number;
  onResize: (id: LibraryColumnId, width: number) => void;
  currentId: number | null;
  onPlay: (index: number) => void;
  onFilter: (field: QuickFilterField, value: string) => void;
  onProperties: (trackId: number) => void;
}) {
  const widths = columns.map((id) => widthOf(id));
  const totalWidth = widths.reduce((sum, width) => sum + width, 0);

  return (
    <div className="overflow-x-auto rounded-lg border border-border bg-surface">
      <table data-testid="library-table" className="w-full table-fixed border-collapse text-[13px]">
        <colgroup>
          {columns.map((id, index) => (
            <col key={id} style={{ width: `${((widths[index] ?? 100) / totalWidth) * 100}%` }} />
          ))}
          <col style={{ width: '44px' }} />
        </colgroup>
        <thead className="border-b border-border">
          <tr>
            {table.getHeaderGroups()[0]?.headers.map((header) => {
              const id = header.id as LibraryColumnId;
              const column = libraryColumn(id);
              const sorted = header.column.getIsSorted();
              const Icon = sorted === 'asc' ? ArrowUp : sorted === 'desc' ? ArrowDown : ArrowUpDown;
              return (
                <th
                  key={id}
                  data-column-id={id}
                  scope="col"
                  aria-sort={sorted === 'asc' ? 'ascending' : sorted === 'desc' ? 'descending' : 'none'}
                  style={{ position: 'relative' }}
                  className={cn(
                    'h-9 px-3 text-[11px] font-semibold tracking-[0.04em] uppercase',
                    column.numeric ? 'text-right' : 'text-left',
                  )}
                >
                  <button
                    type="button"
                    onClick={header.column.getToggleSortingHandler()}
                    className={cn(
                      'inline-flex min-h-9 items-center gap-1 rounded-sm uppercase',
                      column.numeric && 'flex-row-reverse',
                      sorted ? 'text-text' : 'text-text-muted',
                      'hover:text-text',
                    )}
                  >
                    {column.label}
                    <Icon aria-hidden="true" className={cn('size-3', !sorted && 'opacity-40')} />
                    <span className="sr-only">
                      {sorted ? `, sorted ${sorted === 'asc' ? 'ascending' : 'descending'}. ` : '. '}
                      Click to sort {sorted === 'asc' ? 'descending' : 'ascending'}.
                    </span>
                  </button>
                  <ResizeHandle id={id} width={widthOf(id)} onResize={(width) => onResize(id, width)} />
                </th>
              );
            })}
            <th scope="col" className="w-11" aria-label="Actions" />
          </tr>
        </thead>
        <tbody>
          {table.getRowModel().rows.map((row) => (
            <LibraryTableRow
              key={row.id}
              track={row.original}
              index={row.index}
              columns={columns}
              isCurrent={currentId === row.original.id}
              onPlay={onPlay}
              onFilter={onFilter}
              onProperties={onProperties}
            />
          ))}
        </tbody>
      </table>
    </div>
  );
}
