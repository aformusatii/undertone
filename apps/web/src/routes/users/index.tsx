import { createFileRoute, stripSearchParams } from '@tanstack/react-router';
import { UsersListPage } from '@/features/users/pages/UsersListPage.tsx';
import { USERS_SEARCH_DEFAULTS, usersSearchSchema } from '@/features/users/users.search.ts';

// Route files stay thin: URL contract here, UI in features/users.
export const Route = createFileRoute('/users/')({
  validateSearch: usersSearchSchema,
  search: {
    // Keep URLs short: default values are removed (/users instead of
    // /users?page=1&pageSize=10&sortBy=createdAt&sortDir=desc).
    middlewares: [stripSearchParams(USERS_SEARCH_DEFAULTS)],
  },
  component: UsersListPage,
});
