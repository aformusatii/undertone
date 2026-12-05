import type { Track, TrackListQuery, TrackSortField } from '@app/shared';
import { TRACK_SORT_FIELDS } from '@app/shared';
import type { ColumnDef } from '@tanstack/react-table';
import {
  createColumnHelper,
  type PaginationState,
  rowPaginationFeature,
  rowSortingFeature,
  type SortingState,
  tableFeatures,
  type Updater,
  useTable,
} from '@tanstack/react-table';
import { useMemo } from 'react';
import { type LibraryColumnId, libraryColumn } from './columns.ts';

// Sorting and pagination STATE only: rows are already sorted and paged by the
// API, so no client-side row models are registered (same pattern as Users).
const features = tableFeatures({ rowSortingFeature, rowPaginationFeature });

const columnHelper = createColumnHelper<typeof features, Track>();

export type LibrarySearchState = Pick<TrackListQuery, 'page' | 'pageSize' | 'sortBy' | 'sortDir'>;

function isSortField(id: string): id is TrackSortField {
  return (TRACK_SORT_FIELDS as readonly string[]).includes(id);
}

function resolveUpdater<T>(updater: Updater<T>, previous: T): T {
  return typeof updater === 'function' ? (updater as (old: T) => T)(previous) : updater;
}

type UseLibraryTableArgs = {
  tracks: Track[];
  total: number;
  search: LibrarySearchState;
  columns: LibraryColumnId[];
  onSearchChange: (changes: Partial<LibrarySearchState>) => void;
};

/**
 * A controlled TanStack table: sorting/pagination are derived from the URL,
 * and the visible columns come from the device preferences.
 */
export function useLibraryTable({ tracks, total, search, columns, onSearchChange }: UseLibraryTableArgs) {
  const definitions = useMemo(() => {
    const built = columns.map((id) => {
      const column = libraryColumn(id);
      return columnHelper.accessor((row) => column.value(row), {
        id,
        header: column.label,
        enableSorting: column.sortField !== undefined,
      });
    });
    // The accessors return display strings; the table only needs the header
    // and sorting state from them.
    return built as unknown as ColumnDef<typeof features, Track, unknown>[];
  }, [columns]);

  const sorting: SortingState = [{ id: search.sortBy, desc: search.sortDir === 'desc' }];
  const pagination: PaginationState = { pageIndex: search.page - 1, pageSize: search.pageSize };

  return useTable({
    features,
    columns: definitions,
    data: tracks,
    getRowId: (track) => String(track.id),
    state: { sorting, pagination },
    manualSorting: true,
    enableMultiSort: false,
    enableSortingRemoval: false,
    onSortingChange: (updater) => {
      const next = resolveUpdater(updater, sorting)[0];
      if (!next || !isSortField(next.id)) return;
      onSearchChange({ sortBy: next.id, sortDir: next.desc ? 'desc' : 'asc', page: 1 });
    },
    manualPagination: true,
    rowCount: total,
    onPaginationChange: (updater) => {
      const next = resolveUpdater(updater, pagination);
      if (next.pageSize !== pagination.pageSize) {
        onSearchChange({ pageSize: next.pageSize as LibrarySearchState['pageSize'], page: 1 });
      } else {
        onSearchChange({ page: next.pageIndex + 1 });
      }
    },
  });
}

export type LibraryTableInstance = ReturnType<typeof useLibraryTable>;
