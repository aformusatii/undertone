import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';

import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { createPlaylistRequest, playlistsQueryOptions } from '../api/playlists.queries.ts';
import { PlaylistDropTarget } from './PlaylistDropTarget.tsx';
import { PlaylistNameDialog } from './PlaylistNameDialog.tsx';

/**
 * The sidebar's Playlists block (US6 acceptance 1/6): names with counts, a
 * "+ New" button and the empty state. Each row is a drop target for tracks.
 */
export function PlaylistsNav() {
  const playlists = useQuery(playlistsQueryOptions);
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);

  return (
    <div data-testid="playlists-nav" className="mt-5 flex flex-col">
      <div className="flex items-center justify-between px-2.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted">
        <Link to="/playlists" className="no-underline hover:text-text">
          Playlists
        </Link>
        <button
          type="button"
          aria-label="New playlist"
          onClick={() => setCreating(true)}
          className="rounded p-0.5 hover:text-text"
        >
          <Plus className="size-4" aria-hidden="true" />
        </button>
      </div>

      {playlists.data === undefined || playlists.data.length === 0 ? (
        <p className="px-2.5 pt-1 text-xs text-text-muted">
          {playlists.isError ? 'Could not load playlists.' : 'No playlists yet.'}
        </p>
      ) : (
        <ul aria-label="Playlists" className="mt-1 flex flex-col gap-0.5">
          {playlists.data.map((playlist) => (
            <li key={playlist.id}>
              <PlaylistDropTarget
                playlist={playlist}
                className="flex items-center justify-between gap-1 rounded-md px-2.5 py-1.5 text-[13px] text-text-muted no-underline hover:bg-selection hover:text-text data-[status=active]:bg-selection data-[status=active]:text-text"
              >
                <span className="min-w-0 flex-1 truncate">{playlist.name}</span>
                <span className="text-[11px] tabular-nums">{playlist.trackCount}</span>
              </PlaylistDropTarget>
            </li>
          ))}
        </ul>
      )}

      <PlaylistNameDialog
        open={creating}
        onOpenChange={setCreating}
        title="New playlist"
        submitLabel="Create"
        onSubmit={async (name) => {
          await createPlaylistRequest(name);
          await queryClient.invalidateQueries({ queryKey: ['playlists'] });
          toast(`Created “${name}”.`);
        }}
      />
    </div>
  );
}
