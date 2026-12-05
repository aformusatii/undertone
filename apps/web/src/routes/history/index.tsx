import { createFileRoute } from '@tanstack/react-router';
import { HistoryPage } from '@/features/history/pages/HistoryPage.tsx';

export const Route = createFileRoute('/history/')({
  component: HistoryPage,
});
