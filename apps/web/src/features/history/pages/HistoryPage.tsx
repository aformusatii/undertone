import type { PlayEvent, Track } from '@app/shared';
import { useQuery } from '@tanstack/react-query';
import { useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button.tsx';
import { requestAddToPlaylist } from '@/features/playlists/add-to-playlist.ts';
import { ApiError } from '@/lib/api-client.ts';
import { startStation } from '@/player/live-mode.ts';
import { addTracksToQueue, usePlayTrack } from '@/player/use-play-track.ts';
import { historyQueryOptions } from '../api/history.queries.ts';
import { ClearHistoryDialog } from '../components/ClearHistoryDialog.tsx';

/**
 * History (US9#3, FR-091, design/screens/History.dc.html): every play from
 * every device, newest first, grouped by day, with search and a device filter.
 * Each entry can be played (queuing the rest of the displayed list), queued or
 * added to a playlist. Radio sessions show their duration and replay the
 * station. Purely text: no artwork (constitution II).
 */

type DayGroup = { key: string; label: string; events: PlayEvent[] };

const timeFormat = new Intl.DateTimeFormat(undefined, { timeStyle: 'short' });
const dayFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });

function localDayKey(value: Date): string {
  return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, '0')}-${String(
    value.getDate(),
  ).padStart(2, '0')}`;
}

function dayLabel(value: Date): string {
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const key = localDayKey(value);
  if (key === localDayKey(today)) return 'Today';
  if (key === localDayKey(yesterday)) return 'Yesterday';
  return dayFormat.format(value);
}

function groupByDay(events: PlayEvent[]): DayGroup[] {
  const groups: DayGroup[] = [];
  for (const event of events) {
    const date = new Date(event.startedAt);
    const key = localDayKey(date);
    const last = groups[groups.length - 1];
    if (last?.key === key) last.events.push(event);
    else groups.push({ key, label: dayLabel(date), events: [event] });
  }
  return groups;
}

function timeOf(event: PlayEvent): string {
  const date = new Date(event.startedAt);
  return Number.isNaN(date.getTime()) ? '' : timeFormat.format(date);
}

function titleOf(event: PlayEvent): string {
  if (event.kind === 'radio') return event.station?.name ?? 'Deleted station';
  return event.track?.title ?? 'Unavailable track';
}

function subOf(event: PlayEvent): string {
  if (event.kind === 'radio') return 'Radio station';
  if (!event.track) return 'No longer in the library';
  return [event.track.artist, event.track.album].filter(Boolean).join(' · ') || 'Track';
}

function extraOf(event: PlayEvent): string {
  if (event.kind !== 'radio') return '';
  if (event.durationSeconds === null || event.durationSeconds === undefined) return 'Radio';
  const hours = Math.floor(event.durationSeconds / 3_600);
  const minutes = Math.round((event.durationSeconds % 3_600) / 60);
  const length = hours > 0 ? `${hours} h ${minutes} min` : `${Math.max(1, minutes)} min`;
  return `Radio · ${length}`;
}

function available(event: PlayEvent): boolean {
  return event.kind === 'radio' ? event.station !== null : event.track !== null;
}

function HistoryActions({ event, index, playable }: { event: PlayEvent; index: number; playable: Track[] }) {
  const playTrack = usePlayTrack();
  const title = titleOf(event);

  // "Play" from History queues the rest of the displayed list (FR-041).
  function play(): void {
    if (event.kind === 'radio') {
      if (event.station) startStation(event.station);
      return;
    }
    if (event.track) playTrack(playable, index);
  }

  function queue(): void {
    if (event.track) addTracksToQueue([event.track]);
  }

  if (!available(event)) return <span className="text-xs text-text-muted">Unavailable</span>;

  return (
    <div className="flex flex-wrap items-center gap-1">
      <Button type="button" variant="ghost" size="sm" aria-label={`Play ${title}`} onClick={play}>
        Play
      </Button>
      {event.kind === 'track' && event.track ? (
        <>
          <Button type="button" variant="ghost" size="sm" aria-label={`Queue ${title}`} onClick={queue}>
            Queue
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            aria-label={`Add ${title} to a playlist`}
            onClick={() => requestAddToPlaylist({ trackIds: [event.track?.id ?? 0], label: 'the History' })}
          >
            + Playlist
          </Button>
        </>
      ) : null}
    </div>
  );
}

function DesktopRow({ event, index, playable }: { event: PlayEvent; index: number; playable: Track[] }) {
  return (
    <tr data-testid="history-row" className="border-b border-border/60 last:border-0">
      <td className="px-3 py-2 text-xs tabular-nums text-text-muted">{timeOf(event)}</td>
      <td className="max-w-72 truncate px-3 py-2 text-[13px] font-medium">{titleOf(event)}</td>
      <td className="max-w-72 truncate px-3 py-2 text-[13px] text-text-muted">{subOf(event)}</td>
      <td className="px-3 py-2 text-xs tabular-nums text-text-muted">{event.deviceName}</td>
      <td className="px-3 py-2 text-right text-xs tabular-nums text-text-muted">{extraOf(event)}</td>
      <td className="px-3 py-2 text-right">
        <HistoryActions event={event} index={index} playable={playable} />
      </td>
    </tr>
  );
}

function PhoneRow({ event, index, playable }: { event: PlayEvent; index: number; playable: Track[] }) {
  return (
    <li data-testid="history-row" className="border-b border-border/60 px-3 py-2.5 last:border-0">
      <div className="flex items-baseline gap-2">
        <span className="text-[11px] tabular-nums text-text-muted">{timeOf(event)}</span>
        <span className="min-w-0 flex-1 truncate text-[13px] font-medium">{titleOf(event)}</span>
      </div>
      <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2 text-xs text-text-muted">
        <span className="min-w-0 flex-1 truncate">{subOf(event)}</span>
        <span className="tabular-nums">{event.deviceName}</span>
        {extraOf(event) === '' ? null : <span className="tabular-nums">{extraOf(event)}</span>}
      </div>
      <div className="-ml-2 mt-1">
        <HistoryActions event={event} index={index} playable={playable} />
      </div>
    </li>
  );
}

export function HistoryPage() {
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [device, setDevice] = useState('');
  const [page, setPage] = useState(1);
  const [devices, setDevices] = useState<string[]>([]);
  const [clearOpen, setClearOpen] = useState(false);

  // As-you-type search, debounced; a new search starts at page 1.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  const history = useQuery(historyQueryOptions({ q: query, device, page }));
  const events = history.data?.data ?? [];
  const groups = useMemo(() => groupByDay(events), [events]);
  const playable = useMemo(
    () => events.flatMap((event) => (event.kind === 'track' && event.track ? [event.track] : [])),
    [events],
  );

  // Keep the device choices stable while one device is selected.
  useEffect(() => {
    if (device !== '') return;
    setDevices((known) => {
      const merged = [...known];
      for (const event of events) {
        if (!merged.includes(event.deviceName)) merged.push(event.deviceName);
      }
      return merged.sort((a, b) => a.localeCompare(b));
    });
  }, [device, events]);

  const filtered = query !== '' || device !== '';
  const error = history.error;

  return (
    <section aria-labelledby="history-title" className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 id="history-title" className="flex-1 text-xl font-semibold tracking-tight">
          History
        </h1>
        <label className="flex h-8 items-center gap-2 rounded-md border border-border bg-surface px-2.5">
          <span className="sr-only">Search history</span>
          <input
            type="search"
            aria-label="Search history"
            placeholder="Search history…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="w-40 bg-transparent text-[13px] outline-none sm:w-60"
          />
        </label>
        <label className="flex h-8 items-center gap-1.5 text-[13px]">
          <span className="sr-only">Device</span>
          <select
            aria-label="Device"
            value={device}
            onChange={(event) => {
              setDevice(event.target.value);
              setPage(1);
            }}
            className="h-8 rounded-md border border-border bg-surface px-1.5 text-[13px]"
          >
            <option value="">Device: All</option>
            {devices.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <Button type="button" variant="outline" onClick={() => setClearOpen(true)}>
          Clear…
        </Button>
      </div>

      {error ? (
        <div role="alert" className="rounded-lg border border-danger/40 bg-danger/10 px-4 py-3 text-[13px]">
          {error instanceof ApiError ? error.message : 'Could not load the history.'}
          <Button variant="outline" size="sm" className="ml-3" onClick={() => void history.refetch()}>
            Try again
          </Button>
        </div>
      ) : history.isPending ? (
        <div className="h-56 animate-pulse rounded-lg border border-border bg-surface" />
      ) : events.length === 0 ? (
        <div
          data-testid="history-empty"
          className="rounded-lg border border-border bg-surface px-6 py-10 text-center text-[13px] text-text-muted"
        >
          {filtered
            ? 'No plays match this view.'
            : 'Nothing has been played yet. A track appears here after 30 seconds or half its length, and a radio station when you stop listening.'}
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-surface">
          {groups.map((group) => (
            <section key={group.key} aria-label={group.label}>
              <h2
                data-testid="history-day"
                className="px-3 pt-3 pb-1.5 text-[11px] font-semibold tracking-[.04em] text-text-muted uppercase"
              >
                {group.label}
              </h2>
              <table className="hidden w-full border-collapse md:table">
                <thead className="sr-only">
                  <tr>
                    <th scope="col">Time</th>
                    <th scope="col">Title</th>
                    <th scope="col">Details</th>
                    <th scope="col">Device</th>
                    <th scope="col">Length</th>
                    <th scope="col">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {group.events.map((event) => (
                    <DesktopRow
                      key={`${event.id}-desktop`}
                      event={event}
                      index={playable.findIndex((track) => track.id === event.trackId)}
                      playable={playable}
                    />
                  ))}
                </tbody>
              </table>
              <ul className="md:hidden">
                {group.events.map((event) => (
                  <PhoneRow
                    key={`${event.id}-phone`}
                    event={event}
                    index={playable.findIndex((track) => track.id === event.trackId)}
                    playable={playable}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      {history.data && history.data.totalPages > 1 ? (
        <nav aria-label="Pagination" className="flex items-center justify-between text-xs text-text-muted">
          <span className="tabular-nums">
            Page {history.data.page} of {history.data.totalPages} · {history.data.total} plays
          </span>
          <div className="flex items-center gap-1">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Previous page"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Previous
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-label="Next page"
              disabled={page >= history.data.totalPages}
              onClick={() => setPage((current) => current + 1)}
            >
              Next
            </Button>
          </div>
        </nav>
      ) : null}

      <ClearHistoryDialog open={clearOpen} onOpenChange={setClearOpen} />
    </section>
  );
}
