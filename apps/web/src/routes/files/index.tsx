import { createFileRoute } from '@tanstack/react-router';
import { FilesPage } from '@/features/files/pages/FilesPage.tsx';

export const Route = createFileRoute('/files/')({
  component: FilesRoute,
});

function FilesRoute() {
  return <FilesPage path="" />;
}
