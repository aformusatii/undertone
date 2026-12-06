import type { BulkResult } from '@app/shared';
import { useState } from 'react';
import { Button } from '@/components/ui/button.tsx';

/**
 * Inline bulk result (FR-025): successes are never hidden by failures. Shown
 * above the table after a move or delete; details list every failed item and
 * its reason.
 */
export function BulkResultBanner({
  result,
  onDismiss,
}: {
  result: BulkResult | null;
  onDismiss: () => void;
}) {
  const [open, setOpen] = useState(false);
  if (!result) return null;

  const failed = result.items.filter((item) => item.status !== 'done');
  if (failed.length === 0) return null;

  return (
    <div
      role="status"
      data-testid="bulk-result"
      className="rounded-md border border-danger/40 bg-danger/10 px-3 py-2 text-[13px]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-medium">
          {failed.length} of {result.items.length} {result.items.length === 1 ? 'item' : 'items'} failed.
        </span>
        <Button variant="ghost" size="sm" onClick={() => setOpen((value) => !value)}>
          Show details
        </Button>
        <Button variant="ghost" size="sm" onClick={onDismiss}>
          Dismiss
        </Button>
      </div>
      {open ? (
        <ul className="mt-2 space-y-1">
          {failed.map((item) => (
            <li key={`${item.path}-${item.status}`} className="text-text-muted">
              <span className="font-mono text-xs">{item.path}</span> — {item.reason ?? item.status}
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
