import { TRACK_PAGE_SIZES, type TrackListQuery, trackSortFieldSchema } from '@app/shared';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi } from '@tanstack/react-router';
import { Columns3 } from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { PropertiesDialog } from '@/features/metadata/components/PropertiesDialog.tsx';
import { loadDeviceState, saveDeviceState } from '@/player/device-state.ts';
import { queueStore } from '@/player/queue.ts';
import { usePlayTrack } from '@/player/use-play-track.ts';
import { tracksListQueryOptions } from '../api/tracks.queries.ts';
import type { QuickFilterField } from '../columns.ts';
import { ColumnChooser } from '../components/ColumnChooser.tsx';
import { LibraryTable } from '../components/LibraryTable.tsx';
import { QuickFilters } from '../components/QuickFilters.tsx';
import { LibraryListRow } from '../components/TrackRow.tsx';
import { useLibraryTable } from '../use-library-table.ts';
import { useTablePrefs } from '../use-table-prefs.ts';

const route = getRouteApi('/library/');

function Pager({
  page,
  pageSize,
  total,
  totalPages,
  onChange,
}: {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
  onChange: (changes: Partial<TrackListQuery>) => void;
}) {
  const first = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const last = Math.min(total, page * pageSize);

  return (
    <nav
      aria-label="Pagination"
      className="flex flex-col gap-3 border-t border-border px-3 py-2 sm:flex-row sm:items-center sm:justify-between"
    >
      <p className="text-xs text-text-muted tabular-nums" aria-live="polite">
        Showing <span className="font-medium text-text">{first}</span>–
        <span className="font-medium text-text">{last}</span> of{' '}
        <span className="font-medium text-text">{total}</span>
      </p>
      <div className="flex items-center gap-3">
        <label className="flex items-center gap-1.5 text-xs text-text-muted">
          Rows
          <select
            value={pageSize}
            onChange={(event) =>
              onChange({ pageSize: Number(event.target.value) as TrackListQuery['pageSize'], page: 1 })
            }
            className="h-8 rounded-md border border-border bg-surface px-1.5 text-[13px] text-text"
          >
            {TRACK_PAGE_SIZES.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </select>
        </label>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => onChange({ page: page - 1 })}
            className="h-8 rounded-md border border-border px-2.5 text-[13px] hover:bg-selection disabled:opacity-40"
          >
            Previous
          </button>
          <span className="min-w-16 text-center text-xs tabular-nums text-text-muted">
            {page} / {totalPages}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={page >= totalPages}
            onClick={() => onChange({ page: page + 1 })}
            className="h-8 rounded-md border border-border px-2.5 text-[13px] hover:bg-selection disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </nav>
  );
}

/**
 * Library (US5): every indexed track in one sortable, configurable table.
 * The URL is the source of truth for page/sort/filters; column choice, order
 * and widths are device preferences (acceptance 2). On phones the table
 * collapses to two-line rows (ux.md §2).
 */
export function LibraryPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const prefs = useTablePrefs();
  const playTrack = usePlayTrack();
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [propertiesIds, setPropertiesIds] = useState<number[] | null>(null);

  const tracksQuery = useQuery(tracksListQueryOptions(search));
  const result = tracksQuery.data;
  const tracks = result?.data ?? [];

  function updateSearch(changes: Partial<TrackListQuery>) {
    if (changes.sortBy !== undefined && changes.sortDir !== undefined) {
      saveDeviceState({ sortBy: changes.sortBy, sortDir: changes.sortDir });
    }
    void navigate({ search: (prev) => ({ ...prev, ...changes }) });
  }

  // Acceptance 2: the last sort is remembered per device. A link that carries
  // its own sort wins; otherwise apply the stored one once on entry.
  const appliedStoredSort = useRef(false);
  useEffect(() => {
    if (appliedStoredSort.current) return;
    appliedStoredSort.current = true;
    if (new URLSearchParams(window.location.search).has('sortBy')) return;
    const stored = loadDeviceState();
    const sortBy = trackSortFieldSchema.safeParse(stored.sortBy);
    if (!sortBy.success) return;
    const sortDir = stored.sortDir === 'desc' ? 'desc' : 'asc';
    if (sortBy.data === search.sortBy && sortDir === search.sortDir) return;
    void navigate({
      search: (prev) => ({ ...prev, sortBy: sortBy.data, sortDir }),
      replace: true,
    });
  }, [navigate, search.sortBy, search.sortDir]);

  const table = useLibraryTable({
    tracks,
    total: result?.total ?? 0,
    search,
    columns: prefs.columns,
    onSearchChange: updateSearch,
  });

  function onFilter(field: QuickFilterField, value: string) {
    updateSearch({ [field]: value, page: 1 } as Partial<TrackListQuery>);
  }

  function onPlay(index: number) {
    playTrack(tracks, index);
  }

  const filters = { artist: search.artist, album: search.album, genre: search.genre };
  const currentId = queue.current?.track.id ?? null;

  return (
    <section aria-labelledby="library-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 id="library-title" className="text-xl font-semibold tracking-tight">
            Library
          </h1>
          <p className="text-[13px] text-text-muted">
            {result ? `${result.total} tracks` : 'All indexed tracks.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => setChooserOpen(true)}
          className="hidden h-8 items-center gap-1.5 rounded-md border border-border px-2.5 text-[13px] hover:bg-selection md:inline-flex"
        >
          <Columns3 className="size-4" aria-hidden="true" />
          Columns
        </button>
      </div>

      <QuickFilters
        filters={filters}
        onClear={(field) => updateSearch({ [field]: undefined } as Partial<TrackListQuery>)}
      />

      {tracksQuery.isPending ? (
        <div className="h-64 animate-pulse rounded-lg border border-border bg-surface" />
      ) : tracksQuery.isError ? (
        <div className="rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
          <p>Could not load the library.</p>
          <button
            type="button"
            className="mt-2 h-8 rounded-md border border-border px-3 hover:bg-selection"
            onClick={() => void tracksQuery.refetch()}
          >
            Try again
          </button>
        </div>
      ) : tracks.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
          {result && result.total > 0
            ? 'No tracks on this page. Go back to the first page.'
            : 'No tracks match this view.'}
        </div>
      ) : (
        <>
          <div className="hidden md:block">
            <LibraryTable
              table={table}
              columns={prefs.columns}
              widthOf={prefs.widthOf}
              onResize={prefs.resizeColumn}
              currentId={currentId}
              onPlay={onPlay}
              onFilter={onFilter}
              onProperties={(trackId) => setPropertiesIds([trackId])}
            />
          </div>

          <ul
            className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface md:hidden"
            aria-label="Library tracks"
          >
            {tracks.map((track, index) => (
              <LibraryListRow
                key={track.id}
                track={track}
                index={index}
                isCurrent={currentId === track.id}
                onPlay={onPlay}
                onFilter={onFilter}
                onProperties={(trackId) => setPropertiesIds([trackId])}
              />
            ))}
          </ul>

          <div className="rounded-lg border border-border bg-surface">
            <Pager
              page={search.page}
              pageSize={search.pageSize}
              total={result?.total ?? 0}
              totalPages={result?.totalPages ?? 1}
              onChange={updateSearch}
            />
          </div>
        </>
      )}

      <ColumnChooser
        open={chooserOpen}
        onOpenChange={setChooserOpen}
        columns={prefs.columns}
        onToggle={prefs.toggleColumn}
        onMove={prefs.moveColumn}
        onReset={prefs.reset}
      />

      <PropertiesDialog
        open={propertiesIds !== null}
        onOpenChange={(open) => {
          if (!open) setPropertiesIds(null);
        }}
        trackIds={propertiesIds ?? []}
      />
    </section>
  );
}
