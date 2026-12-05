import type { UserRole } from '@app/shared';
import { cn } from '@/lib/utils.ts';

const ROLE_STYLES: Record<UserRole, string> = {
  admin: 'bg-ink text-ink-foreground',
  editor: 'bg-secondary text-secondary-foreground ring-1 ring-inset ring-primary/20',
  viewer: 'bg-muted text-muted-foreground ring-1 ring-inset ring-border',
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: 'Admin',
  editor: 'Editor',
  viewer: 'Viewer',
};

export function RoleBadge({ role }: { role: UserRole }) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-md px-2 py-0.5 text-xs font-medium tracking-wide uppercase',
        ROLE_STYLES[role],
      )}
    >
      {ROLE_LABELS[role]}
    </span>
  );
}
