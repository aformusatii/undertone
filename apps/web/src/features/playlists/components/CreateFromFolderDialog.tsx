import type { Playlist } from '@app/shared';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { createPlaylistFromFolderRequest } from '../api/playlists.queries.ts';
import { PlaylistNameDialog } from './PlaylistNameDialog.tsx';

/**
 * "Create playlist from folder" (US6 acceptance 2, SC-004). The owner opens the
 * folder's context menu, confirms the (pre-filled, editable) folder name, and
 * the playlist is created — three interactions, never more.
 */
export function CreateFromFolderDialog({
  folder,
  defaultName,
  trackCount,
  open,
  onOpenChange,
  onCreated,
}: {
  folder: string;
  defaultName: string;
  trackCount: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated?: (playlist: Playlist) => void;
}) {
  const queryClient = useQueryClient();

  return (
    <PlaylistNameDialog
      open={open}
      onOpenChange={onOpenChange}
      title="Create playlist from folder"
      description={`All ${trackCount} track${trackCount === 1 ? '' : 's'} in “${defaultName}” and its sub-folders, in folder order.`}
      submitLabel="Create playlist"
      initialName={defaultName}
      onSubmit={async (name) => {
        const playlist = await createPlaylistFromFolderRequest(folder, name);
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ['playlists'] }),
          queryClient.invalidateQueries({ queryKey: ['playlists', playlist.id] }),
        ]);
        toast(`Created “${playlist.name}” with ${playlist.trackCount} tracks.`);
        onCreated?.(playlist);
      }}
    />
  );
}
