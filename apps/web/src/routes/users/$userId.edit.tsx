import { createFileRoute } from '@tanstack/react-router';
import { EditUserPage } from '@/features/users/pages/EditUserPage.tsx';

export const Route = createFileRoute('/users/$userId/edit')({
  component: EditUserPage,
});
