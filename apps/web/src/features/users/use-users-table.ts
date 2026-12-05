import type { User, UserSortField } from '@app/shared';
import { USER_SORT_FIELDS } from '@app/shared';
import {
  createColumnHelper,
  type PaginationState,
  rowPaginationFeature,
  rowSortingFeature,
  type SortingState,
  tableFeatures,
  type Updater,
  useTable,
} from '@tanstack/react-table';
import type { UsersSearch } from './users.search.ts';

// TanStack Table v9 makes you register the features you use. We only need
// sorting and pagination STATE + APIs; the rows are already sorted and paged
// by the server, so no client-side row models are registered.
const features = tableFeatures({ rowSortingFeature, rowPaginationFeature });

const columnHelper = createColumnHelper<typeof features, User>();

/**
 * Column definitions. The ids match the API's `sortBy` whitelist, which lets
 * the table's sorting state map 1:1 onto the URL. Rendering of cells lives in
 * UsersTable/UsersCardList, so these stay small.
 */
export const userColumns = columnHelper.columns([
  columnHelper.accessor((row) => `${row.firstName} ${row.lastName}`, {
    id: 'firstName',
    header: 'Name',
  }),
  columnHelper.accessor('email', { header: 'Email' }),
  columnHelper.accessor('role', { header: 'Role' }),
  columnHelper.accessor('status', { header: 'Status' }),
  columnHelper.accessor('createdAt', { header: 'Created' }),
  columnHelper.display({ id: 'actions', header: 'Actions', enableSorting: false }),
]);

function isSortField(id: string): id is UserSortField {
  return (USER_SORT_FIELDS as readonly string[]).includes(id);
}

/** Applies a TanStack "updater" (a value or a function of the old value). */
function resolveUpdater<T>(updater: Updater<T>, previous: T): T {
  return typeof updater === 'function' ? (updater as (old: T) => T)(previous) : updater;
}

type UseUsersTableArgs = {
  users: User[];
  total: number;
  search: UsersSearch;
  /** Called with the changed search params; the caller updates the URL. */
  onSearchChange: (changes: Partial<UsersSearch>) => void;
};

/**
 * A "controlled" table: its sorting and pagination state are DERIVED from the
 * URL search params, and every change is sent back to the URL. The URL is the
 * single source of truth, so reload, back/forward and shared links all work.
 */
export function useUsersTable({ users, total, search, onSearchChange }: UseUsersTableArgs) {
  const sorting: SortingState = [{ id: search.sortBy, desc: search.sortDir === 'desc' }];
  // The table counts pages from 0, the URL (and API) from 1.
  const pagination: PaginationState = { pageIndex: search.page - 1, pageSize: search.pageSize };

  return useTable({
    features,
    columns: userColumns,
    data: users,
    getRowId: (user) => String(user.id),
    state: { sorting, pagination },

    manualSorting: true,
    enableMultiSort: false,
    // There is always exactly one sort column; a third click flips the
    // direction instead of "unsorting".
    enableSortingRemoval: false,
    onSortingChange: (updater) => {
      const next = resolveUpdater(updater, sorting)[0];
      if (!next || !isSortField(next.id)) return;
      // A new order makes the old page number meaningless: go back to page 1.
      onSearchChange({ sortBy: next.id, sortDir: next.desc ? 'desc' : 'asc', page: 1 });
    },

    manualPagination: true,
    rowCount: total,
    onPaginationChange: (updater) => {
      const next = resolveUpdater(updater, pagination);
      if (next.pageSize !== pagination.pageSize) {
        onSearchChange({ pageSize: next.pageSize as UsersSearch['pageSize'], page: 1 });
      } else {
        onSearchChange({ page: next.pageIndex + 1 });
      }
    },
  });
}

export type UsersTableInstance = ReturnType<typeof useUsersTable>;
