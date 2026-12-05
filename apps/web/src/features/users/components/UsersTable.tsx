import type { User } from '@app/shared';
import type { Header } from '@tanstack/react-table';
import { ArrowDownIcon, ArrowUpDownIcon, ArrowUpIcon } from 'lucide-react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table.tsx';
import { cn } from '@/lib/utils.ts';
import { formatDate, fullName } from '../format.ts';
import type { UsersTableInstance } from '../use-users-table.ts';
import { RoleBadge } from './RoleBadge.tsx';
import { StatusBadge } from './StatusBadge.tsx';
import { UserRowActions } from './UserRowActions.tsx';

// Low-priority columns are hidden on tablets (md) and shown from lg up.
const RESPONSIVE_COLUMN_CLASS: Record<string, string> = {
  status: 'hidden lg:table-cell',
  createdAt: 'hidden lg:table-cell',
};

type AnyHeader = Header<UsersTableInstance['_features'], User, unknown>;

/**
 * Accessible sortable header: a real <button> inside a <th aria-sort>, so it
 * is reachable with Tab, works with Enter/Space and announces its state.
 */
function SortableHeader({ header }: { header: AnyHeader }) {
  const sorted = header.column.getIsSorted(); // 'asc' | 'desc' | false
  const label = String(header.column.columnDef.header);
  const Icon = sorted === 'asc' ? ArrowUpIcon : sorted === 'desc' ? ArrowDownIcon : ArrowUpDownIcon;

  return (
    <button
      type="button"
      onClick={header.column.getToggleSortingHandler()}
      className={cn(
        '-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-md px-2 font-medium outline-none',
        'hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50',
        sorted ? 'text-foreground' : 'text-muted-foreground',
      )}
    >
      {label}
      <Icon aria-hidden="true" className={cn('size-3.5', !sorted && 'opacity-50')} />
      <span className="sr-only">
        {sorted ? `, sorted ${sorted === 'asc' ? 'ascending' : 'descending'}. ` : '. '}
        Click to sort {sorted === 'asc' ? 'descending' : 'ascending'}.
      </span>
    </button>
  );
}

type UsersTableProps = {
  table: UsersTableInstance;
  onDelete: (user: User) => void;
  canMutate: boolean;
};

export function UsersTable({ table, onDelete, canMutate }: UsersTableProps) {
  return (
    <Table>
      <TableHeader>
        {table.getHeaderGroups().map((headerGroup) => (
          <TableRow key={headerGroup.id} className="hover:bg-transparent">
            {headerGroup.headers.map((header) => {
              const sorted = header.column.getIsSorted();
              const canSort = header.column.getCanSort();
              return (
                <TableHead
                  key={header.id}
                  scope="col"
                  aria-sort={
                    canSort
                      ? sorted === 'asc'
                        ? 'ascending'
                        : sorted === 'desc'
                          ? 'descending'
                          : 'none'
                      : undefined
                  }
                  className={cn(
                    'h-12 text-xs tracking-wide uppercase',
                    RESPONSIVE_COLUMN_CLASS[header.column.id],
                    header.column.id === 'actions' && 'text-right',
                  )}
                >
                  {canSort ? (
                    <SortableHeader header={header} />
                  ) : (
                    <span className="sr-only">{String(header.column.columnDef.header)}</span>
                  )}
                </TableHead>
              );
            })}
          </TableRow>
        ))}
      </TableHeader>
      <TableBody>
        {table.getRowModel().rows.map((row) => {
          const user = row.original;
          return (
            <TableRow key={row.id}>
              <TableCell className="font-medium">{fullName(user)}</TableCell>
              <TableCell className="max-w-64 truncate text-muted-foreground">{user.email}</TableCell>
              <TableCell>
                <RoleBadge role={user.role} />
              </TableCell>
              <TableCell className={RESPONSIVE_COLUMN_CLASS.status}>
                <StatusBadge status={user.status} />
              </TableCell>
              <TableCell
                className={cn('text-muted-foreground tabular-nums', RESPONSIVE_COLUMN_CLASS.createdAt)}
              >
                <time dateTime={user.createdAt}>{formatDate(user.createdAt)}</time>
              </TableCell>
              <TableCell className="text-right">
                <UserRowActions user={user} onDelete={onDelete} canMutate={canMutate} />
              </TableCell>
            </TableRow>
          );
        })}
      </TableBody>
    </Table>
  );
}
