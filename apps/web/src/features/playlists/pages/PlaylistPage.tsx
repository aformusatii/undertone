import type { PlaylistEntry } from '@app/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, GripVertical, Music2, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog.tsx';
import { Button } from '@/components/ui/button.tsx';
import {
  addPlaylistEntriesRequest,
  deletePlaylistRequest,
  duplicatePlaylistRequest,
  playlistQueryOptions,
  removePlaylistEntriesRequest,
  removeUnavailableEntriesRequest,
  renamePlaylistRequest,
  reorderPlaylistEntriesRequest,
} from '../api/playlists.queries.ts';
import { PlaylistNameDialog } from '../components/PlaylistNameDialog.tsx';
import { UnavailableEntries } from '../components/UnavailableEntries.tsx';
import { formatDuration, usePlaylistPlayback } from '../use-playlist-playback.ts';

/**
 * A playlist page (US6 acceptance 5/7/8): count and total duration, play all or
 * from any entry, shuffle play, drag reorder, remove, rename, duplicate and
 * delete with confirmation. Files are never touched here.
 *
 * Unavailable entries stay visible with their last known file name, are left
 * out of playback (so "next" skips them) and can be removed in one action.
 */

const ROW = 'flex min-h-14 items-center gap-2 border-b border-border px-2 last:border-0';

function fileStem(relativePath: string): string {
  const name = relativePath.split('/').pop() ?? relativePath;
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** The row label: the track title, or the last known file name when gone. */
function entryTitle(entry: PlaylistEntry): string {
  if (entry.track) return entry.track.title;
  return entry.unavailablePath === null || entry.unavailablePath === undefined
    ? 'Unavailable'
    : fileStem(entry.unavailablePath);
}

export function PlaylistPage({ playlistId }: { playlistId: number }) {
  const query = useQuery(playlistQueryOptions(playlistId));
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const { playAll, playFrom, shuffleAll } = usePlaylistPlayback(query.data);

  const [renameOpen, setRenameOpen] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragId, setDragId] = useState<number | null>(null);

  const playlist = query.data;

  async function refresh(): Promise<void> {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] }),
      queryClient.invalidateQueries({ queryKey: ['playlists'] }),
    ]);
  }

  async function reorder(entryIds: number[]): Promise<void> {
    try {
      await reorderPlaylistEntriesRequest(playlistId, entryIds);
      await refresh();
    } catch {
      toast('Could not save the new order.');
      await refresh();
    }
  }

  function moveEntry(entryId: number, targetId: number): void {
    if (playlist === undefined || entryId === targetId) return;
    const ids = playlist.entries.map((entry) => entry.id);
    const from = ids.indexOf(entryId);
    const to = ids.indexOf(targetId);
    if (from < 0 || to < 0) return;
    const next = [...ids];
    next.splice(from, 1);
    next.splice(to, 0, entryId);
    void reorder(next);
  }

  function moveBy(entryId: number, direction: -1 | 1): void {
    if (playlist === undefined) return;
    const ids = playlist.entries.map((entry) => entry.id);
    const index = ids.indexOf(entryId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= ids.length) return;
    const next = [...ids];
    const [moved] = next.splice(index, 1);
    if (moved === undefined) return;
    next.splice(target, 0, moved);
    void reorder(next);
  }

  async function removeEntry(entry: PlaylistEntry): Promise<void> {
    const title = entryTitle(entry);
    const response = await removePlaylistEntriesRequest(playlistId, [entry.id]).catch(() => null);
    if (response === null) {
      toast('Could not remove the entry.');
      return;
    }
    await refresh();
    toast(`Removed “${title}” from the playlist.`, {
      duration: 8_000,
      action:
        entry.track === null
          ? undefined
          : {
              label: 'Undo',
              onClick: () => {
                void undoRemove(entry, title);
              },
            },
    });
  }

  /** Re-adds the track and puts it back at its old position (order preserved). */
  async function undoRemove(entry: PlaylistEntry, title: string): Promise<void> {
    if (entry.track === null) return;
    try {
      const after = await addPlaylistEntriesRequest(playlistId, [entry.track.id], 'add');
      const added = after.entries.at(-1);
      const order = after.entries.map((item) => item.id);
      if (added) {
        const currentIndex = order.indexOf(added.id);
        order.splice(currentIndex, 1);
        order.splice(Math.min(entry.position, order.length), 0, added.id);
        await reorderPlaylistEntriesRequest(playlistId, order);
      }
      await refresh();
      toast(`Restored “${title}”.`);
    } catch {
      toast('Could not undo the removal.');
    }
  }

  if (query.isPending) {
    return <div className="h-40 animate-pulse rounded-lg border border-border bg-surface" />;
  }

  if (query.isError || playlist === undefined) {
    return (
      <div className="rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
        <p>This playlist does not exist.</p>
        <Button variant="outline" size="sm" className="mt-3" onClick={() => void refresh()}>
          Try again
        </Button>
      </div>
    );
  }

  const unavailableCount = playlist.entries.filter((entry) => entry.unavailable).length;

  return (
    <section aria-labelledby="playlist-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 id="playlist-title" className="text-lg font-semibold tracking-tight">
          {playlist.name}
        </h1>
        <span data-testid="playlist-meta" className="text-[13px] text-text-muted">
          {playlist.trackCount} track{playlist.trackCount === 1 ? '' : 's'} ·{' '}
          {formatDuration(playlist.totalDurationMs)}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" onClick={() => playAll()} disabled={playlist.trackCount === 0}>
          Play all
        </Button>
        <Button size="sm" variant="outline" onClick={() => shuffleAll()} disabled={playlist.trackCount === 0}>
          Shuffle play
        </Button>
        <Button size="sm" variant="outline" onClick={() => setRenameOpen(true)}>
          Rename
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void duplicatePlaylistRequest(playlistId)
              .then(async (copy) => {
                await refresh();
                toast(`Duplicated to “${copy.name}”.`);
              })
              .catch(() => toast('Could not duplicate the playlist.'))
              .finally(() => setBusy(false));
          }}
        >
          Duplicate
        </Button>
        <Button size="sm" variant="destructive" onClick={() => setDeleteOpen(true)}>
          Delete
        </Button>
      </div>

      <UnavailableEntries
        count={unavailableCount}
        busy={busy}
        onRemove={() => {
          setBusy(true);
          void removeUnavailableEntriesRequest(playlistId)
            .then(async () => {
              await refresh();
              toast(
                `Removed ${unavailableCount} unavailable ${unavailableCount === 1 ? 'track' : 'tracks'}.`,
              );
            })
            .catch(() => toast('Could not remove the unavailable tracks.'))
            .finally(() => setBusy(false));
        }}
      />

      {playlist.entries.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
          This playlist is empty. Add tracks from Files, the Library or a selection.
        </div>
      ) : (
        <ol
          aria-label="Playlist entries"
          className="overflow-hidden rounded-lg border border-border bg-surface"
        >
          {playlist.entries.map((entry, index) => {
            const title = entryTitle(entry);
            return (
              <li
                key={entry.id}
                data-testid="playlist-entry"
                data-unavailable={entry.unavailable}
                draggable
                onDragStart={(event) => {
                  setDragId(entry.id);
                  event.dataTransfer.effectAllowed = 'move';
                  event.dataTransfer.setData('application/x-undertone-entry', String(entry.id));
                }}
                onDragEnd={() => setDragId(null)}
                onDragOver={(event) => {
                  if (!event.dataTransfer.types.includes('application/x-undertone-entry')) return;
                  event.preventDefault();
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  const dragged = Number(event.dataTransfer.getData('application/x-undertone-entry'));
                  setDragId(null);
                  if (Number.isInteger(dragged) && dragged > 0) moveEntry(dragged, entry.id);
                }}
                className={`${ROW} ${dragId === entry.id ? 'opacity-60' : ''}`}
              >
                <span className="w-6 shrink-0 text-right text-xs tabular-nums text-text-muted">
                  {entry.position + 1}
                </span>
                <GripVertical className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                {entry.unavailable ? (
                  <span className="flex min-w-0 flex-1 flex-wrap items-center gap-2 px-1">
                    <Music2 className="size-4 shrink-0 text-text-muted" aria-hidden="true" />
                    <span data-testid="playlist-entry-title" className="truncate text-[15px] text-text-muted">
                      {title}
                    </span>
                    <span className="rounded bg-selection px-1.5 py-0.5 text-[11px] text-text-muted">
                      Unavailable
                    </span>
                  </span>
                ) : (
                  <button
                    type="button"
                    aria-label={`Play ${title}`}
                    onClick={() => playFrom(entry.id)}
                    className="flex min-w-0 flex-1 flex-wrap items-baseline gap-x-2 px-1 py-2 text-left hover:text-brand"
                  >
                    <span data-testid="playlist-entry-title" className="truncate text-[15px] font-medium">
                      {title}
                    </span>
                    <span className="truncate text-[13px] text-text-muted">
                      {[entry.track?.artist, entry.track?.album].filter(Boolean).join(' · ')}
                    </span>
                  </button>
                )}
                <span className="shrink-0 text-[13px] tabular-nums text-text-muted">
                  {entry.unavailable ? '—' : formatDuration(entry.track?.durationMs ?? 0)}
                </span>
                <span className="flex shrink-0 items-center">
                  <button
                    type="button"
                    aria-label={`Move ${title} up`}
                    disabled={index === 0}
                    onClick={() => moveBy(entry.id, -1)}
                    className="inline-flex size-9 items-center justify-center rounded text-text-muted hover:bg-selection hover:text-text disabled:opacity-30"
                  >
                    <ArrowUp className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${title} down`}
                    disabled={index === playlist.entries.length - 1}
                    onClick={() => moveBy(entry.id, 1)}
                    className="inline-flex size-9 items-center justify-center rounded text-text-muted hover:bg-selection hover:text-text disabled:opacity-30"
                  >
                    <ArrowDown className="size-4" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Remove ${title}`}
                    onClick={() => void removeEntry(entry)}
                    className="inline-flex size-9 items-center justify-center rounded text-text-muted hover:bg-selection hover:text-danger"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                </span>
              </li>
            );
          })}
        </ol>
      )}

      <PlaylistNameDialog
        open={renameOpen}
        onOpenChange={setRenameOpen}
        title="Rename playlist"
        submitLabel="Save name"
        initialName={playlist.name}
        onSubmit={async (name) => {
          await renamePlaylistRequest(playlistId, name);
          await refresh();
        }}
      />

      <AlertDialog open={deleteOpen} onOpenChange={setDeleteOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete playlist</AlertDialogTitle>
            <AlertDialogDescription>
              Delete “{playlist.name}” and its {playlist.trackCount} track
              {playlist.trackCount === 1 ? '' : 's'} from this list? The files themselves are not deleted.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                void deletePlaylistRequest(playlistId)
                  .then(async () => {
                    await refresh();
                    toast(`Deleted “${playlist.name}”.`);
                    navigate({ to: '/playlists' });
                  })
                  .catch(() => toast('Could not delete the playlist.'));
              }}
            >
              Delete playlist
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
