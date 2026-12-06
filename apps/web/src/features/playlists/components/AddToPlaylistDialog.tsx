import type { Playlist, PlaylistSummary } from '@app/shared';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { Input } from '@/components/ui/input.tsx';
import { Label } from '@/components/ui/label.tsx';
import { showUndoToast } from '@/features/files/use-undo.ts';
import { ApiError } from '@/lib/api-client.ts';
import { closeAddToPlaylist, getAddToPlaylistTarget, subscribeAddToPlaylist } from '../add-to-playlist.ts';
import {
  addPlaylistEntriesRequest,
  createPlaylistRequest,
  fetchPlaylist,
  playlistsQueryOptions,
  removePlaylistEntriesRequest,
} from '../api/playlists.queries.ts';

type Pending = {
  playlist: PlaylistSummary;
  duplicates: number;
  stage: 'confirm' | 'duplicates';
};

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

/**
 * "Add to playlist" (US6 acceptance 1, 3, 4). The list shows the filter field
 * and "New playlist…" at the top, and playlists most recently used first. A
 * folder with more than 100 tracks is confirmed with its exact count, and
 * tracks already in the target playlist ask whether to add or skip duplicates.
 */
export function AddToPlaylistDialog() {
  const target = useSyncExternalStore(subscribeAddToPlaylist, getAddToPlaylistTarget, getAddToPlaylistTarget);
  const open = target !== null;
  const queryClient = useQueryClient();
  const playlists = useQuery({ ...playlistsQueryOptions, enabled: open });

  const [filter, setFilter] = useState('');
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);
  const [pending, setPending] = useState<Pending | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // A new target starts a fresh dialog, never the previous one's question.
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset only on open/close.
  useEffect(() => {
    setFilter('');
    setNewName('');
    setCreating(false);
    setPending(null);
    setError(null);
    setBusy(false);
  }, [open, target?.trackIds.join(',')]);

  const sorted = [...(playlists.data ?? [])].sort((left, right) =>
    right.updatedAt.localeCompare(left.updatedAt),
  );
  const visible = sorted.filter((playlist) =>
    playlist.name.toLowerCase().includes(filter.trim().toLowerCase()),
  );

  function finish(message: string, playlistId: number, addedEntryIds: number[]): void {
    void queryClient.invalidateQueries({ queryKey: ['playlists'] });
    void queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] });
    if (addedEntryIds.length === 0) {
      toast(message);
    } else {
      showUndoToast(message, async () => {
        await removePlaylistEntriesRequest(playlistId, addedEntryIds);
        await queryClient.invalidateQueries({ queryKey: ['playlists'] });
        await queryClient.invalidateQueries({ queryKey: ['playlists', playlistId] });
      });
    }
    closeAddToPlaylist();
  }

  async function add(playlist: PlaylistSummary, before: Playlist, duplicate: 'add' | 'skip'): Promise<void> {
    if (target === null) return;
    setBusy(true);
    setError(null);
    try {
      const after = await addPlaylistEntriesRequest(playlist.id, target.trackIds, duplicate);
      const beforeIds = new Set(before.entries.map((entry) => entry.id));
      const addedIds = after.entries.filter((entry) => !beforeIds.has(entry.id)).map((entry) => entry.id);
      const skipped = target.trackIds.length - addedIds.length;
      if (duplicate === 'skip' && skipped > 0) {
        finish(`Skipped ${plural(skipped, 'duplicate')} in “${playlist.name}”.`, playlist.id, addedIds);
      } else {
        finish(`Added ${plural(addedIds.length, 'track')} to “${playlist.name}”.`, playlist.id, addedIds);
      }
    } catch (addError) {
      setError(addError instanceof ApiError ? addError.message : 'Could not add the tracks.');
      setBusy(false);
    }
  }

  async function choose(playlist: PlaylistSummary): Promise<void> {
    if (target === null) return;
    setBusy(true);
    setError(null);
    try {
      const detail = await fetchPlaylist(playlist.id);
      const present = new Set(detail.entries.map((entry) => entry.track?.id).filter(Boolean));
      const duplicates = target.trackIds.filter((id) => present.has(id)).length;
      if (target.trackIds.length > 100) {
        setPending({ playlist, duplicates, stage: 'confirm' });
        setBusy(false);
        return;
      }
      if (duplicates > 0) {
        setPending({ playlist, duplicates, stage: 'duplicates' });
        setBusy(false);
        return;
      }
      await add(playlist, detail, 'add');
    } catch (chooseError) {
      setError(chooseError instanceof ApiError ? chooseError.message : 'Could not add the tracks.');
      setBusy(false);
    }
  }

  async function createAndAdd(): Promise<void> {
    if (target === null) return;
    setBusy(true);
    setError(null);
    try {
      const playlist = await createPlaylistRequest(newName.trim());
      await add(playlist, playlist, 'add');
    } catch (createError) {
      setError(createError instanceof ApiError ? createError.message : 'Could not create the playlist.');
      setBusy(false);
    }
  }

  async function continuePending(duplicate: 'add' | 'skip'): Promise<void> {
    if (pending === null) return;
    const before = await fetchPlaylist(pending.playlist.id).catch(() => null);
    if (before === null) {
      setError('Could not load the playlist.');
      return;
    }
    await add(pending.playlist, before, duplicate);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) closeAddToPlaylist();
      }}
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add to playlist</DialogTitle>
          <DialogDescription>
            {target === null ? '' : `${plural(target.trackIds.length, 'track')} from ${target.label}.`}
          </DialogDescription>
        </DialogHeader>

        {pending !== null ? (
          <div className="flex flex-col gap-3 text-[13px]">
            {pending.stage === 'confirm' ? (
              <p>
                Add {plural(target?.trackIds.length ?? 0, 'track')} to “{pending.playlist.name}”?
              </p>
            ) : (
              <p>
                {plural(pending.duplicates, 'track')} {pending.duplicates === 1 ? 'is' : 'are'} already in “
                {pending.playlist.name}”. Add them again or skip them?
              </p>
            )}
            <div className="flex flex-wrap justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => closeAddToPlaylist()}>
                Cancel
              </Button>
              {pending.stage === 'confirm' ? (
                <Button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    if (pending.duplicates > 0) {
                      setPending({ ...pending, stage: 'duplicates' });
                    } else {
                      void continuePending('add');
                    }
                  }}
                >
                  Add {plural(target?.trackIds.length ?? 0, 'track')}
                </Button>
              ) : (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={busy}
                    onClick={() => void continuePending('skip')}
                  >
                    Skip duplicates
                  </Button>
                  <Button type="button" disabled={busy} onClick={() => void continuePending('add')}>
                    Add duplicates
                  </Button>
                </>
              )}
            </div>
          </div>
        ) : creating ? (
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              void createAndAdd();
            }}
          >
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-to-playlist-name">Playlist name</Label>
              <Input
                id="add-to-playlist-name"
                aria-label="Playlist name"
                value={newName}
                onChange={(event) => setNewName(event.target.value)}
                autoFocus
                placeholder="Road trip"
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => setCreating(false)}>
                Back
              </Button>
              <Button type="submit" disabled={busy || newName.trim() === ''}>
                Create
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-col gap-2">
            <Button type="button" variant="outline" onClick={() => setCreating(true)}>
              New playlist…
            </Button>
            <div className="flex flex-col gap-1.5">
              <Label htmlFor="add-to-playlist-filter" className="sr-only">
                Filter playlists
              </Label>
              <Input
                id="add-to-playlist-filter"
                aria-label="Filter playlists"
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
                placeholder="Filter playlists…"
              />
            </div>
            <ul className="max-h-64 overflow-y-auto" aria-label="Playlists">
              {visible.length === 0 ? (
                <li className="px-1 py-2 text-[13px] text-text-muted">
                  {sorted.length === 0 ? 'No playlists yet.' : 'No playlist matches.'}
                </li>
              ) : (
                visible.map((playlist) => (
                  <li key={playlist.id}>
                    <button
                      type="button"
                      aria-label={playlist.name}
                      disabled={busy}
                      onClick={() => void choose(playlist)}
                      className="flex min-h-11 w-full items-center justify-between gap-2 rounded px-2 text-left text-[13px] hover:bg-selection"
                    >
                      <span className="truncate">{playlist.name}</span>
                      <span className="shrink-0 text-xs text-text-muted">
                        {plural(playlist.trackCount, 'track')}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
            <div className="flex justify-end">
              <Button type="button" variant="outline" onClick={() => closeAddToPlaylist()}>
                Cancel
              </Button>
            </div>
          </div>
        )}

        {error === null ? null : (
          <p role="alert" className="text-[13px] text-danger">
            {error}
          </p>
        )}
      </DialogContent>
    </Dialog>
  );
}
