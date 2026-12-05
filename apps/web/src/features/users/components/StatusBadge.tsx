import type { UserStatus } from '@app/shared';
import { cn } from '@/lib/utils.ts';

export const STATUS_LABELS: Record<UserStatus, string> = {
  active: 'Active',
  inactive: 'Inactive',
};

/** A coloured dot plus text: colour is never the only signal (a11y). */
export function StatusBadge({ status }: { status: UserStatus }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-sm">
      <span
        aria-hidden="true"
        className={cn(
          'size-2 rounded-full',
          status === 'active' ? 'bg-emerald-500 shadow-[0_0_0_3px] shadow-emerald-500/15' : 'bg-zinc-300',
        )}
      />
      <span className={status === 'active' ? 'text-foreground' : 'text-muted-foreground'}>
        {STATUS_LABELS[status]}
      </span>
    </span>
  );
}
