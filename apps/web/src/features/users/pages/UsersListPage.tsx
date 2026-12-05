import type { User } from '@app/shared';
import { useQuery } from '@tanstack/react-query';
import { getRouteApi, Link } from '@tanstack/react-router';
import { PlusIcon } from 'lucide-react';
import { useState } from 'react';
import { OFFLINE_MESSAGE_ID } from '@/components/OfflineBanner.tsx';
import { Button } from '@/components/ui/button.tsx';
import { useOnlineStatus } from '@/lib/use-online-status.ts';
import { cn } from '@/lib/utils.ts';
import { usersListQueryOptions } from '../api/users.queries.ts';
import { DeleteUserDialog } from '../components/DeleteUserDialog.tsx';
import { PaginationBar } from '../components/PaginationBar.tsx';
import { SortSelect } from '../components/SortSelect.tsx';
import { UsersCardList } from '../components/UsersCardList.tsx';
import {
  UsersListEmpty,
  UsersListError,
  UsersListPageOutOfRange,
  UsersListSkeleton,
} from '../components/UsersListStates.tsx';
import { UsersTable } from '../components/UsersTable.tsx';
import { useUsersTable } from '../use-users-table.ts';
import type { UsersSearch } from '../users.search.ts';

// `getRouteApi` gives typed access to the /users route (its search params)
// without importing the route file, which avoids circular imports.
const route = getRouteApi('/users/');

export function UsersListPage() {
  const search = route.useSearch();
  const navigate = route.useNavigate();
  const isOnline = useOnlineStatus();
  const [userToDelete, setUserToDelete] = useState<User | null>(null);

  const usersQuery = useQuery(usersListQueryOptions(search));
  const result = usersQuery.data;

  function updateSearch(changes: Partial<UsersSearch>) {
    // `replace: false` keeps every page/sort change in the history, so the
    // browser Back button steps through them.
    navigate({ search: (prev) => ({ ...prev, ...changes }) });
  }

  const table = useUsersTable({
    users: result?.data ?? [],
    total: result?.total ?? 0,
    search,
    onSearchChange: updateSearch,
  });

  function handleDeleted() {
    // Deleting the only row on the last page would leave an empty page.
    if (result && result.data.length === 1 && search.page > 1) {
      updateSearch({ page: search.page - 1 });
    }
  }

  let content: React.ReactNode;
  if (usersQuery.isPending) {
    content = <UsersListSkeleton rows={Math.min(search.pageSize, 10)} />;
  } else if (usersQuery.isError && !result) {
    content = <UsersListError message={usersQuery.error.message} onRetry={() => usersQuery.refetch()} />;
  } else if (result && result.total === 0) {
    content = <UsersListEmpty canMutate={isOnline} />;
  } else if (result && result.data.length === 0) {
    content = <UsersListPageOutOfRange lastPage={result.totalPages} />;
  } else {
    content = (
      <>
        <div className="md:hidden">
          <UsersCardList table={table} onDelete={setUserToDelete} canMutate={isOnline} />
        </div>
        <div className="hidden md:block">
          <UsersTable table={table} onDelete={setUserToDelete} canMutate={isOnline} />
        </div>
      </>
    );
  }

  const showControls = result !== undefined && result.total > 0;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Users</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {result
              ? `${result.total} people with access to the workspace.`
              : 'People with access to the workspace.'}
          </p>
        </div>
        {isOnline ? (
          <Button asChild size="lg">
            <Link to="/users/new">
              <PlusIcon /> Add user
            </Link>
          </Button>
        ) : (
          <Button size="lg" disabled aria-describedby={OFFLINE_MESSAGE_ID}>
            <PlusIcon /> Add user
          </Button>
        )}
      </div>

      {showControls && (
        <div className="md:hidden">
          <SortSelect table={table} />
        </div>
      )}

      <section
        aria-label="Users list"
        className={cn(
          'overflow-hidden rounded-xl border bg-card shadow-xs transition-opacity',
          // Previous data stays visible while the next page loads; dim it so
          // the change is noticeable without a layout jump.
          usersQuery.isPlaceholderData && 'opacity-60',
        )}
      >
        {usersQuery.isError && result && (
          <p role="alert" className="border-b bg-destructive/5 px-4 py-2 text-sm text-destructive">
            Could not refresh the list: {usersQuery.error.message}
          </p>
        )}
        {content}
        {showControls && <PaginationBar table={table} total={result.total} />}
      </section>

      <DeleteUserDialog user={userToDelete} onClose={() => setUserToDelete(null)} onDeleted={handleDeleted} />
    </div>
  );
}
