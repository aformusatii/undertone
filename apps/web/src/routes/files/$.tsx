import { createFileRoute } from '@tanstack/react-router';
import { SectionStub } from '@/components/SectionStub.tsx';

// Every folder path is addressable: /files/Jazz/Late%20Night.
export const Route = createFileRoute('/files/$')({
  component: FolderRoute,
});

function FolderRoute() {
  const { _splat } = Route.useParams();
  return (
    <SectionStub
      title={_splat || 'Files'}
      description="Browse the music folder, play tracks and organise files. Folder listings arrive with the first story."
    />
  );
}
