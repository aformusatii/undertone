import { type SortDirection, USER_SORT_FIELDS, type UserSortField } from '@app/shared';
import { Label } from '@/components/ui/label.tsx';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select.tsx';
import type { UsersTableInstance } from '../use-users-table.ts';

const FIELD_LABELS: Record<UserSortField, string> = {
  firstName: 'Name',
  lastName: 'Last name',
  email: 'Email',
  role: 'Role',
  status: 'Status',
  createdAt: 'Created',
};

const DIRECTION_LABELS: Record<SortDirection, string> = { asc: 'A → Z', desc: 'Z → A' };
const DATE_DIRECTION_LABELS: Record<SortDirection, string> = { asc: 'oldest first', desc: 'newest first' };

// One option per field and direction, e.g. "email:asc".
const OPTIONS = USER_SORT_FIELDS.flatMap((field) =>
  (['asc', 'desc'] as const).map((dir) => ({
    value: `${field}:${dir}`,
    label: `${FIELD_LABELS[field]} (${field === 'createdAt' ? DATE_DIRECTION_LABELS[dir] : DIRECTION_LABELS[dir]})`,
  })),
);

/** Mobile replacement for clickable column headers. */
export function SortSelect({ table }: { table: UsersTableInstance }) {
  const current = table.state.sorting[0];
  const value = current ? `${current.id}:${current.desc ? 'desc' : 'asc'}` : undefined;

  return (
    <div className="flex items-center gap-2">
      <Label htmlFor="sort-select" className="shrink-0 text-sm text-muted-foreground">
        Sort by
      </Label>
      <Select
        value={value}
        onValueChange={(next) => {
          const [id, dir] = next.split(':');
          if (id && dir) table.setSorting([{ id, desc: dir === 'desc' }]);
        }}
      >
        <SelectTrigger id="sort-select" className="w-full min-w-0">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {OPTIONS.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
