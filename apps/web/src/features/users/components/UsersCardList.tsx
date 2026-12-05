import type { User } from '@app/shared';
import { formatDate, fullName } from '../format.ts';
import type { UsersTableInstance } from '../use-users-table.ts';
import { RoleBadge } from './RoleBadge.tsx';
import { StatusBadge } from './StatusBadge.tsx';
import { UserRowActions } from './UserRowActions.tsx';

type UsersCardListProps = {
  table: UsersTableInstance;
  onDelete: (user: User) => void;
  canMutate: boolean;
};

/**
 * Mobile layout. It renders the SAME table instance as UsersTable (TanStack
 * Table is headless), so sorting and paging behave identically on every size.
 */
export function UsersCardList({ table, onDelete, canMutate }: UsersCardListProps) {
  return (
    <ul className="divide-y divide-border">
      {table.getRowModel().rows.map((row) => {
        const user = row.original;
        return (
          <li key={row.id} className="flex items-start gap-3 px-4 py-4">
            <div className="min-w-0 flex-1 space-y-1.5">
              <p className="truncate font-medium">{fullName(user)}</p>
              <p className="truncate text-sm text-muted-foreground" title={user.email}>
                {user.email}
              </p>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-0.5">
                <RoleBadge role={user.role} />
                <StatusBadge status={user.status} />
                <span className="text-xs text-muted-foreground tabular-nums">
                  Created <time dateTime={user.createdAt}>{formatDate(user.createdAt)}</time>
                </span>
              </div>
            </div>
            <UserRowActions user={user} onDelete={onDelete} canMutate={canMutate} />
          </li>
        );
      })}
    </ul>
  );
}
