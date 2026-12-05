import type { MetadataField, ProposalField } from '@app/shared';
import { useState } from 'react';

/**
 * Review mode for one track (ux.md §5, US7#5/#6): current → proposed with a
 * per-field checkbox. Nothing is saved until the owner accepts; "Discard"
 * leaves every value untouched.
 */
export function ReviewPanel({
  fields,
  explanation,
  busy = false,
  source,
  onAccept,
  onDiscard,
}: {
  fields: ProposalField[];
  explanation?: string;
  busy?: boolean;
  source: 'lookup' | 'ai';
  onAccept: (fields: MetadataField[]) => void;
  onDiscard: () => void;
}) {
  const [selected, setSelected] = useState<Set<MetadataField>>(
    () => new Set(fields.map((field) => field.field)),
  );

  const toggle = (field: MetadataField) => {
    setSelected((previous) => {
      const next = new Set(previous);
      if (next.has(field)) next.delete(field);
      else next.add(field);
      return next;
    });
  };

  return (
    <section
      data-testid="review-panel"
      aria-label="Proposed metadata"
      className="flex min-h-0 flex-1 flex-col gap-3 border-t border-border px-4 py-3"
    >
      <div>
        <h3 className="text-[13px] font-semibold">
          Review the {source === 'ai' ? 'AI’s' : 'lookup'} proposal
        </h3>
        <p className="text-xs text-text-muted">
          Nothing changes until you accept. Untick anything you want to keep.
        </p>
      </div>

      {explanation ? (
        <p
          data-testid="ai-explanation"
          className="rounded-md border border-border bg-selection px-3 py-2 text-[13px] text-text"
        >
          {explanation}
        </p>
      ) : null}

      {fields.length === 0 ? (
        <p data-testid="review-empty" className="text-[13px] text-text-muted">
          No new values were proposed for this track.
        </p>
      ) : (
        <ul className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto">
          {fields.map((field) => (
            <li
              key={field.field}
              data-testid={`review-${field.field}`}
              className="flex items-start gap-3 rounded-md border border-border px-2.5 py-2"
            >
              <input
                type="checkbox"
                aria-label={`Accept ${field.field}`}
                checked={selected.has(field.field)}
                onChange={() => toggle(field.field)}
                className="mt-0.5 size-4 accent-[var(--ut-brand)]"
              />
              <span className="w-24 shrink-0 text-xs text-text-muted">{field.field}</span>
              <span className="min-w-0 flex-1 text-[13px]">
                <span className="text-text-muted">{field.current ?? '—'}</span>
                <span aria-hidden="true" className="mx-1.5 text-text-muted">
                  →
                </span>
                <span className="font-medium text-text">{field.proposed}</span>
              </span>
            </li>
          ))}
        </ul>
      )}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          data-testid="accept-all"
          disabled={busy || fields.length === 0}
          onClick={() => onAccept(fields.map((field) => field.field))}
          className="h-8 rounded-md bg-brand px-3 text-[13px] font-medium text-brand-text hover:opacity-90 disabled:opacity-40"
        >
          Accept all
        </button>
        <button
          type="button"
          data-testid="accept-selected"
          disabled={busy || selected.size === 0}
          onClick={() => onAccept([...selected])}
          className="h-8 rounded-md border border-border px-3 text-[13px] hover:bg-selection disabled:opacity-40"
        >
          Accept selected
        </button>
        <button
          type="button"
          data-testid="discard-proposal"
          disabled={busy}
          onClick={onDiscard}
          className="h-8 rounded-md border border-border px-3 text-[13px] text-text-muted hover:bg-selection hover:text-text disabled:opacity-40"
        >
          Discard
        </button>
      </div>
    </section>
  );
}
