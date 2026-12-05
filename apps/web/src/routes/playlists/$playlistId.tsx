import { createFileRoute } from '@tanstack/react-router';
import { PlaylistPage } from '@/features/playlists/pages/PlaylistPage.tsx';

export const Route = createFileRoute('/playlists/$playlistId')({
  component: PlaylistRoute,
});

function PlaylistRoute() {
  const { playlistId } = Route.useParams();
  return <PlaylistPage playlistId={Number.parseInt(playlistId, 10)} />;
}
