import { createFileRoute } from '@tanstack/react-router';
import { NewUserPage } from '@/features/users/pages/NewUserPage.tsx';

export const Route = createFileRoute('/users/new')({
  component: NewUserPage,
});
