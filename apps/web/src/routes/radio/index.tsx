import { createFileRoute } from '@tanstack/react-router';
import { RadioPage } from '@/features/radio/pages/RadioPage.tsx';

export const Route = createFileRoute('/radio/')({
  component: RadioPage,
});
