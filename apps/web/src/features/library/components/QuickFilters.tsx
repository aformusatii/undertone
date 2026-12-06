import { X } from 'lucide-react';
import type { QuickFilterField } from '../columns.ts';

export type ActiveFilters = Partial<Record<QuickFilterField, string>>;

const LABELS: Record<QuickFilterField, string> = {
  artist: 'Artist',
  album: 'Album',
  genre: 'Genre',
};

/**
 * Quick filters (FR-053, acceptance 6). Clicking a value in the table sets one
 * of these; the chips show what is active and remove it again.
 */
export function QuickFilters({
  filters,
  onClear,
}: {
  filters: ActiveFilters;
  onClear: (field: QuickFilterField) => void;
}) {
  const active = (Object.entries(filters) as [QuickFilterField, string | undefined][]).filter(
    (entry): entry is [QuickFilterField, string] => Boolean(entry[1]),
  );
  if (active.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="filter-chips">
      {active.map(([field, value]) => (
        <span
          key={field}
          data-testid="filter-chip"
          className="inline-flex min-h-8 items-center gap-1 rounded-full border border-border bg-surface px-2.5 text-[13px]"
        >
          <span className="text-text-muted">{LABELS[field]}:</span>
          <span className="max-w-48 truncate">{value}</span>
          <button
            type="button"
            aria-label={`Clear ${field} filter`}
            onClick={() => onClear(field)}
            className="rounded-full p-0.5 text-text-muted hover:bg-selection hover:text-text"
          >
            <X className="size-3.5" aria-hidden="true" />
          </button>
        </span>
      ))}
    </div>
  );
}
