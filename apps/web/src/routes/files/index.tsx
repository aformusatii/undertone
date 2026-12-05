import { createFileRoute } from '@tanstack/react-router';
import { SectionStub } from '@/components/SectionStub.tsx';

export const Route = createFileRoute('/files/')({
  component: FilesRoute,
});

function FilesRoute() {
  return (
    <SectionStub
      title="Files"
      description="Browse the music folder, play tracks and organise files. Folder listings arrive with the first story."
    />
  );
}
