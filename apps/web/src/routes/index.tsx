import { createFileRoute, redirect } from '@tanstack/react-router';

// "/" has no page of its own: the users list is the home page.
export const Route = createFileRoute('/')({
  beforeLoad: () => {
    throw redirect({ to: '/users' });
  },
});
