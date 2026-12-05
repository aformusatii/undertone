import { createFileRoute } from '@tanstack/react-router';
import { SectionStub } from '@/components/SectionStub.tsx';

export const Route = createFileRoute('/playlists/')({
  component: PlaylistsRoute,
});

function PlaylistsRoute() {
  return <SectionStub title="Playlists" description="Playlists arrive with the Playlists story." />;
}
