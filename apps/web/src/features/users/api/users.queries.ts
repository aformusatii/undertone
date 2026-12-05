import type { Paginated, User, UsersListQuery } from '@app/shared';
import { keepPreviousData, queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client.ts';

/**
 * Query keys in one place. Everything starts with 'users', so a mutation can
 * invalidate every users query with `invalidateQueries({ queryKey: usersKeys.all })`.
 */
export const usersKeys = {
  all: ['users'] as const,
  list: (query: UsersListQuery) => ['users', 'list', query] as const,
  detail: (id: number) => ['users', 'detail', id] as const,
};

export function usersListQueryOptions(query: UsersListQuery) {
  return queryOptions({
    queryKey: usersKeys.list(query),
    queryFn: ({ signal }) => {
      const params = new URLSearchParams({
        page: String(query.page),
        pageSize: String(query.pageSize),
        sortBy: query.sortBy,
        sortDir: query.sortDir,
      });
      return apiRequest<Paginated<User>>(`/api/users?${params}`, { signal });
    },
    // Keep showing the current page while the next one loads, instead of
    // flashing a skeleton on every page or sort change.
    placeholderData: keepPreviousData,
  });
}

export function userQueryOptions(id: number) {
  return queryOptions({
    queryKey: usersKeys.detail(id),
    queryFn: ({ signal }) => apiRequest<User>(`/api/users/${id}`, { signal }),
  });
}
