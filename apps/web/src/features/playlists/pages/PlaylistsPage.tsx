import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button.tsx';
import { createPlaylistRequest, playlistsQueryOptions } from '../api/playlists.queries.ts';
import { PlaylistNameDialog } from '../components/PlaylistNameDialog.tsx';
import { formatDuration } from '../use-playlist-playback.ts';

/**
 * Playlists overview (US6 acceptance 1/8). The phone reaches this section from
 * its bottom navigation; the same list also sits in the desktop sidebar.
 */
export function PlaylistsPage() {
  const playlists = useQuery(playlistsQueryOptions);
  const queryClient = useQueryClient();
  const [creating, setCreating] = useState(false);

  return (
    <section aria-labelledby="playlists-title" className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 id="playlists-title" className="text-lg font-semibold tracking-tight">
          Playlists
        </h1>
        <Button size="sm" className="ml-auto" onClick={() => setCreating(true)}>
          <Plus className="size-4" aria-hidden="true" />
          New playlist
        </Button>
      </div>

      {playlists.isPending ? (
        <div className="h-40 animate-pulse rounded-lg border border-border bg-surface" />
      ) : playlists.data === undefined || playlists.data.length === 0 ? (
        <div className="rounded-lg border border-border bg-surface px-4 py-10 text-center text-[13px] text-text-muted">
          No playlists yet. Select tracks in Files or the Library and choose “Add to playlist”.
        </div>
      ) : (
        <ul aria-label="Playlists" className="overflow-hidden rounded-lg border border-border bg-surface">
          {playlists.data.map((playlist) => (
            <li key={playlist.id} className="border-b border-border last:border-0">
              <Link
                to="/playlists/$playlistId"
                params={{ playlistId: String(playlist.id) }}
                aria-label={playlist.name}
                className="flex min-h-14 items-center justify-between gap-3 px-3 no-underline hover:bg-selection/60"
              >
                <span className="truncate text-[15px] font-medium">{playlist.name}</span>
                <span className="shrink-0 text-[13px] tabular-nums text-text-muted">
                  {playlist.trackCount} track{playlist.trackCount === 1 ? '' : 's'} ·{' '}
                  {formatDuration(playlist.totalDurationMs)}
                </span>
              </Link>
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
    </section>
  );
}
