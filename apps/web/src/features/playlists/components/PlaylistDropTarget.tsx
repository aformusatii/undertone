import type { PlaylistSummary } from '@app/shared';
import { useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import { toast } from 'sonner';
import { readDraggedTrackIds } from '@/features/files/drag.ts';
import { showUndoToast } from '@/features/files/use-undo.ts';
import { cn } from '@/lib/utils.ts';
import {
  addPlaylistEntriesRequest,
  fetchPlaylist,
  removePlaylistEntriesRequest,
} from '../api/playlists.queries.ts';

/**
 * A playlist in the sidebar is a drop target for track rows (US6 acceptance 6,
 * ux.md §3): dropping adds the tracks at the end and offers Undo for 8
 * seconds. Folders are not dropped here (their recursive expansion belongs to
 * the Add-to-playlist dialog); the menu path is the touch equivalent.
 */
export function PlaylistDropTarget({
  playlist,
  children,
  className,
}: {
  playlist: PlaylistSummary;
  children: ReactNode;
  className: string;
}) {
  const queryClient = useQueryClient();
  const [dragOver, setDragOver] = useState(false);

  async function drop(trackIds: number[]): Promise<void> {
    const before = await fetchPlaylist(playlist.id);
    const after = await addPlaylistEntriesRequest(playlist.id, trackIds, 'add');
    const beforeIds = new Set(before.entries.map((entry) => entry.id));
    const addedIds = after.entries.filter((entry) => !beforeIds.has(entry.id)).map((entry) => entry.id);
    await queryClient.invalidateQueries({ queryKey: ['playlists'] });
    await queryClient.invalidateQueries({ queryKey: ['playlists', playlist.id] });
    showUndoToast(
      `Added ${addedIds.length} track${addedIds.length === 1 ? '' : 's'} to “${playlist.name}”.`,
      async () => {
        await removePlaylistEntriesRequest(playlist.id, addedIds);
        await queryClient.invalidateQueries({ queryKey: ['playlists'] });
        await queryClient.invalidateQueries({ queryKey: ['playlists', playlist.id] });
      },
    );
  }

  return (
    <Link
      to="/playlists/$playlistId"
      params={{ playlistId: String(playlist.id) }}
      aria-label={playlist.name}
      data-testid="playlist-drop-target"
      data-playlist={playlist.name}
      onDragOver={(event) => {
        if (!event.dataTransfer.types.includes('application/x-undertone-track-ids')) return;
        event.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(event) => {
        setDragOver(false);
        const trackIds = readDraggedTrackIds(event);
        if (trackIds.length === 0) return;
        event.preventDefault();
        void drop(trackIds).catch(() => toast('Could not add the tracks to the playlist.'));
      }}
      className={cn(className, dragOver && 'ring-2 ring-brand ring-inset')}
    >
      {children}
    </Link>
  );
}
