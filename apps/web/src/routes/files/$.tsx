import { createFileRoute } from '@tanstack/react-router';
import { FilesPage } from '@/features/files/pages/FilesPage.tsx';

// Every folder path is addressable: /files/Jazz/Late%20Night.
export const Route = createFileRoute('/files/$')({
  component: FolderRoute,
});

function FolderRoute() {
  const { _splat } = Route.useParams();
  return <FilesPage path={_splat ?? ''} />;
}
