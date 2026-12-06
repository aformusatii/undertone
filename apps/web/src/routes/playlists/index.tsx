import { createFileRoute } from '@tanstack/react-router';
import { PlaylistsPage } from '@/features/playlists/pages/PlaylistsPage.tsx';

export const Route = createFileRoute('/playlists/')({
  component: PlaylistsPage,
});
