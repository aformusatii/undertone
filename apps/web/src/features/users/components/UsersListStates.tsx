import { Link } from '@tanstack/react-router';
import { AlertTriangleIcon, PlusIcon, UsersIcon } from 'lucide-react';
import { Button } from '@/components/ui/button.tsx';
import { Skeleton } from '@/components/ui/skeleton.tsx';

// The non-happy states of the users list, kept together so the page
// component reads as a simple "which state are we in?" switch.

export function UsersListSkeleton({ rows }: { rows: number }) {
  return (
    <div role="status" aria-busy="true" className="divide-y">
      <span className="sr-only">Loading users…</span>
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows never reorder
        <div key={i} className="flex items-center gap-4 px-4 py-4">
          <Skeleton className="h-4 w-36" />
          <Skeleton className="hidden h-4 w-56 md:block" />
          <Skeleton className="h-5 w-16" />
          <Skeleton className="ml-auto h-8 w-20" />
        </div>
      ))}
    </div>
  );
}

export function UsersListError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <AlertTriangleIcon aria-hidden="true" className="size-8 text-destructive" />
      <div>
        <p className="font-medium">Could not load users</p>
        <p className="mt-1 text-sm text-muted-foreground">{message}</p>
      </div>
      <Button variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}

export function UsersListEmpty({ canMutate }: { canMutate: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <div className="rounded-full bg-secondary p-3">
        <UsersIcon aria-hidden="true" className="size-6 text-secondary-foreground" />
      </div>
      <div>
        <p className="font-medium">No users yet</p>
        <p className="mt-1 text-sm text-muted-foreground">Add the first one, or run `npm run db:seed`.</p>
      </div>
      {canMutate && (
        <Button asChild>
          <Link to="/users/new">
            <PlusIcon /> Add user
          </Link>
        </Button>
      )}
    </div>
  );
}

/** The URL points past the last page (e.g. an old link after deletions). */
export function UsersListPageOutOfRange({ lastPage }: { lastPage: number }) {
  return (
    <div className="flex flex-col items-center gap-3 px-6 py-16 text-center">
      <p className="font-medium">This page is empty</p>
      <p className="text-sm text-muted-foreground">There are only {lastPage} pages of users.</p>
      <Button asChild variant="outline">
        <Link to="/users" from="/users/" search={(prev) => ({ ...prev, page: lastPage })}>
          Go to page {lastPage}
        </Link>
      </Button>
    </div>
  );
}
