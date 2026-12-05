import { createFileRoute } from '@tanstack/react-router';
import { SectionStub } from '@/components/SectionStub.tsx';

export const Route = createFileRoute('/history/')({
  component: HistoryRoute,
});

function HistoryRoute() {
  return <SectionStub title="History" description="Playback history arrives with the History story." />;
}
