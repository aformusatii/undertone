import { createFileRoute } from '@tanstack/react-router';
import { SectionStub } from '@/components/SectionStub.tsx';

export const Route = createFileRoute('/library/')({
  component: LibraryRoute,
});

function LibraryRoute() {
  return (
    <SectionStub
      title="Library"
      description="The sortable library table, metadata and search arrive with the Library story."
    />
  );
}
