import { useQuery } from '@tanstack/react-query';
import { Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import {
  libraryStatsQueryOptions,
  rescanStatusQueryOptions,
  settingsQueryOptions,
  useRescanLibrary,
} from '../api/settings.queries.ts';

function formatDuration(ms: number): string {
  const minutes = Math.round(ms / 60_000);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  return `${hours} h ${minutes % 60} min`;
}

function formatBytes(bytes: number): string {
  if (bytes < 1_000) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let value = bytes / 1_000;
  let unit = 0;
  while (value >= 1_000 && unit < units.length - 1) {
    value /= 1_000;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

function formatWhen(iso: string | null): string {
  if (iso === null) return 'never';
  return new Date(iso).toLocaleString();
}

/**
 * Settings › Library (T069, FR-012): read-only music folder, statistics, the
 * manual "Rescan library" action with progress and last-scan status. External
 * changes normally arrive through the watcher/periodic scan within a minute;
 * the Rescan button is the explicit fallback.
 */
export function LibrarySection() {
  const settings = useQuery(settingsQueryOptions);
  const stats = useQuery(libraryStatsQueryOptions);
  const rescanStatus = useQuery(rescanStatusQueryOptions);
  const rescan = useRescanLibrary();

  const running = rescanStatus.data?.running ?? false;

  return (
    <section aria-label="Library" className="rounded-lg border border-border bg-surface">
      <h2 className="border-b border-border px-4 py-2.5 text-[13px] font-semibold">Library</h2>
      <div className="space-y-3 px-4 py-3 text-[13px]">
        <div className="grid gap-1.5 sm:grid-cols-[10rem_1fr]">
          <span className="text-text-muted">Music folder</span>
          <code className="break-all rounded bg-background px-1.5 py-0.5 text-xs">
            {settings.data?.musicDir ?? 'Loading…'}
          </code>
          <span className="text-text-muted">Tracks</span>
          <span className="tabular-nums">{stats.data?.tracks ?? '—'}</span>
          <span className="text-text-muted">Folders</span>
          <span className="tabular-nums">{stats.data?.folders ?? '—'}</span>
          <span className="text-text-muted">Total time</span>
          <span className="tabular-nums">
            {stats.data ? formatDuration(stats.data.totalDurationMs) : '—'}
          </span>
          <span className="text-text-muted">Total size</span>
          <span className="tabular-nums">{stats.data ? formatBytes(stats.data.totalBytes) : '—'}</span>
          <span className="text-text-muted">Last scan</span>
          <span>{formatWhen(stats.data?.lastScanAt ?? rescanStatus.data?.lastScanAt ?? null)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={() => rescan.mutate()}
            disabled={running || rescan.isPending}
          >
            {running ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <RefreshCw className="size-3.5" aria-hidden="true" />
            )}
            {running ? 'Rescanning…' : 'Rescan library'}
          </Button>
          <span className="text-xs text-text-muted" aria-live="polite">
            {running
              ? `Scanning… ${Math.round((rescanStatus.data?.progress ?? 0) * 100)}%`
              : rescanStatus.data?.lastScanAt
                ? `Last scan added ${rescanStatus.data.added}, removed ${rescanStatus.data.removed}, updated ${rescanStatus.data.updated}.`
                : 'No scan has finished yet.'}
          </span>
        </div>
        <p className="text-xs text-text-muted">
          Subfolders are watched automatically; external changes appear within a minute without a rescan.
        </p>
      </div>
    </section>
  );
}
