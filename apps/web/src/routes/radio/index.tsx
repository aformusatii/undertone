import { createFileRoute } from '@tanstack/react-router';
import { SectionStub } from '@/components/SectionStub.tsx';

export const Route = createFileRoute('/radio/')({
  component: RadioRoute,
});

function RadioRoute() {
  return (
    <SectionStub
      title="Radio"
      description="Internet radio stations and the directory search arrive with the Radio story."
    />
  );
}
