import type { Track } from '@app/shared';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate } from '@tanstack/react-router';
import { Folder, MoreHorizontal, Music2 } from 'lucide-react';
import { DropdownMenu } from 'radix-ui';
import { Fragment, useCallback, useEffect, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils.ts';
import { formatTime } from '@/player/audio-engine.ts';
import { saveDeviceState } from '@/player/device-state.ts';
import { queueStore } from '@/player/queue.ts';
import { addTracksToQueue, playNextTracks, usePlayTrack } from '@/player/use-play-track.ts';
import { folderQueryOptions } from '../api/files.queries.ts';
import { TrackColumnCells, TrackColumnHeaders } from '../components/TrackColumns.tsx';

/** "" is the music root; route splats never keep leading/trailing slashes. */
export function normalizeFolderPath(value: string | undefined): string {
  return (value ?? '').replace(/^\/+|\/+$/g, '');
}

function FolderCrumb({ path, label }: { path: string; label: string }) {
  if (path === '') {
    return (
      <Link to="/files" className="text-text-muted no-underline hover:text-text">
        {label}
      </Link>
    );
  }
  return (
    <Link to="/files/$" params={{ _splat: path }} className="text-text-muted no-underline hover:text-text">
      {label}
    </Link>
  );
}

function TrackActions({ track, onPlay }: { track: Track; onPlay: () => void }) {
  const itemClass =
    'cursor-pointer rounded px-2 py-1.5 text-[13px] outline-none data-[highlighted]:bg-selection';
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={`Actions for ${track.title}`}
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
          <DropdownMenu.Item className={itemClass} onSelect={onPlay}>
            Play
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => playNextTracks([track])}>
            Play next
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemClass} onSelect={() => addTracksToQueue([track])}>
            Add to queue
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/**
 * The folder view (US1): breadcrumb, folders before files, rich columns on
 * desktop, two-line rows on phones. Double-click/Enter plays on desktop, a tap
 * plays on phone; starting a track queues the rest of the displayed list.
 */
export function FilesPage({ path }: { path: string }) {
  const folderPath = normalizeFolderPath(path);
  const { data, isPending, isError, refetch } = useQuery(folderQueryOptions(folderPath));
  const navigate = useNavigate();
  const playTrack = usePlayTrack();
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const currentId = queue.current?.track.id ?? null;

  const openFolder = useCallback(
    (target: string) => {
      if (target === '') void navigate({ to: '/files' });
      else void navigate({ to: '/files/$', params: { _splat: target } });
    },
    [navigate],
  );
  const parent = data?.parent ?? null;

  // FR-046: the device remembers the last folder it was in.
  useEffect(() => {
    saveDeviceState({ lastView: folderPath === '' ? 'files' : `files/${folderPath}` });
  }, [folderPath]);

  // Backspace / Alt+ArrowUp goes to the parent folder (ux.md §4).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }
      if (event.key !== 'Backspace' && !(event.altKey && event.key === 'ArrowUp')) return;
      if (parent === null) return;
      event.preventDefault();
      openFolder(parent);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [parent, openFolder]);

  const segments =
    folderPath === ''
      ? []
      : folderPath.split('/').map((name, index, all) => ({
          name,
          path: all.slice(0, index + 1).join('/'),
        }));

  return (
    <section aria-labelledby="files-title" className="flex flex-col gap-3">
      <h1 id="files-title" className="sr-only">
        Files
      </h1>

      <div className="flex flex-wrap items-center gap-2">
        <nav
          aria-label="Breadcrumb"
          className="flex min-w-0 flex-wrap items-center gap-1 text-sm text-text-muted"
        >
          {segments.length === 0 ? (
            <span aria-current="page" className="font-semibold text-text">
              Music
            </span>
          ) : (
            <FolderCrumb path="" label="Music" />
          )}
          {segments.map((segment, index) => {
            const isLast = index === segments.length - 1;
            return (
              <Fragment key={segment.path}>
                <span aria-hidden="true">/</span>
                {isLast ? (
                  <span aria-current="page" className="truncate font-semibold text-text">
                    {segment.name}
                  </span>
                ) : (
                  <FolderCrumb path={segment.path} label={segment.name} />
                )}
              </Fragment>
            );
          })}
        </nav>
      </div>

      {isPending ? (
        <div className="h-40 animate-pulse rounded-lg border border-border bg-surface" />
      ) : isError ? (
        <div className="rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
          <p>Could not load this folder.</p>
          <button
            type="button"
            className="mt-2 h-8 rounded-md border border-border px-3 text-[13px] hover:bg-selection"
            onClick={() => void refetch()}
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          {data.folders.length === 0 && data.files.length === 0 ? (
            <div className="rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
              {folderPath === ''
                ? 'Your music folder is empty. Add audio files to it.'
                : 'This folder has no music.'}
            </div>
          ) : null}

          <div className="hidden overflow-x-auto rounded-lg border border-border bg-surface md:block">
            <table className="w-full border-collapse text-[13px]" aria-label="Folder contents">
              <thead className="border-b border-border">
                <tr>
                  <th className="w-8 px-3 py-2" aria-label="Type" />
                  <TrackColumnHeaders />
                  <th className="w-10 px-1 py-2" aria-label="Actions" />
                </tr>
              </thead>
              <tbody>
                {data.folders.map((folder) => (
                  <tr
                    key={folder.path}
                    data-testid="folder-row"
                    className="border-b border-border last:border-0 hover:bg-selection/60"
                  >
                    <td className="px-3 py-2 text-text-muted">
                      <Folder className="size-4" aria-hidden="true" />
                    </td>
                    <td colSpan={6} className="px-3 py-2">
                      <Link
                        to="/files/$"
                        params={{ _splat: folder.path }}
                        className="font-medium text-text no-underline hover:underline"
                      >
                        {folder.name}
                      </Link>
                      <span className="ml-2 text-xs text-text-muted">{folder.trackCount ?? 0} tracks</span>
                    </td>
                    <td />
                  </tr>
                ))}
                {data.files.map((track, index) => (
                  <tr
                    key={track.id}
                    data-testid="track-row"
                    tabIndex={0}
                    onDoubleClick={() => playTrack(data.files, index)}
                    onKeyDown={(event) => {
                      if (event.key !== 'Enter') return;
                      event.preventDefault();
                      playTrack(data.files, index);
                    }}
                    className={cn(
                      'border-b border-border last:border-0 hover:bg-selection/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand',
                      currentId === track.id && 'bg-selection',
                    )}
                  >
                    <td className="px-3 py-1.5 text-text-muted">
                      <Music2 className="size-3.5" aria-hidden="true" />
                    </td>
                    <TrackColumnCells track={track} />
                    <td className="px-1">
                      <TrackActions track={track} onPlay={() => playTrack(data.files, index)} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ul
            className="flex flex-col divide-y divide-border rounded-lg border border-border bg-surface md:hidden"
            aria-label="Folder contents"
          >
            {data.folders.map((folder) => (
              <li key={folder.path} data-testid="folder-row">
                <Link
                  to="/files/$"
                  params={{ _splat: folder.path }}
                  className="flex min-h-14 items-center gap-3 px-4 py-3 no-underline"
                >
                  <Folder className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1 truncate text-[15px] font-medium">{folder.name}</span>
                  <span className="text-[13px] text-text-muted">{folder.trackCount ?? 0} tracks</span>
                </Link>
              </li>
            ))}
            {data.files.map((track, index) => (
              <li
                key={track.id}
                data-testid="track-row"
                className={cn(
                  'flex min-h-14 items-center gap-1 px-2',
                  currentId === track.id && 'bg-selection',
                )}
              >
                <button
                  type="button"
                  onClick={() => playTrack(data.files, index)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded-md px-2 py-2 text-left"
                >
                  <Music2 className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-medium">{track.title}</span>
                    <span className="block truncate text-[13px] text-text-muted">
                      {[track.artist ?? 'Unknown artist', track.album].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <span className="text-[13px] tabular-nums text-text-muted">
                    {formatTime(track.durationMs)}
                  </span>
                </button>
                <TrackActions track={track} onPlay={() => playTrack(data.files, index)} />
              </li>
            ))}
          </ul>

          {data.folders.length > 0 || data.files.length > 0 ? (
            <p className="text-xs text-text-muted">
              {data.folders.length} folders · {data.files.length} tracks
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
