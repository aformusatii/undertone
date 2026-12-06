import type { BulkLookupResult, MetadataField, ProposalField } from '@app/shared';
import { useState } from 'react';
import { EDITABLE_FIELDS } from '../fields.ts';

/**
 * Bulk mode of the Properties dialog (US7#8, FR-072): shared fields show
 * "Mixed" when the selection disagrees and stay untouched unless the owner
 * types in them. Bulk lookup results are reviewed per track before acceptance.
 */
export function BulkEditDialog({
  trackTitles,
  shared,
  draft,
  onChange,
  busy,
  error,
  proposals,
  onSave,
  onReset,
  onLookup,
  onAcceptTrack,
  onAcceptAll,
  onDiscard,
}: {
  trackTitles: Map<number, string>;
  shared: Map<MetadataField, string | null>;
  draft: Partial<Record<MetadataField, string>>;
  onChange: (field: MetadataField, value: string) => void;
  busy: boolean;
  error: string | null;
  proposals: BulkLookupResult[] | null;
  onSave: () => void;
  onReset: () => void;
  onLookup: () => void;
  onAcceptTrack: (trackId: number, fields: MetadataField[]) => void;
  onAcceptAll: () => void;
  onDiscard: () => void;
}) {
  const dirty = Object.keys(draft).length > 0;

  return (
    <>
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto px-4 py-3 md:grid-cols-2">
        <div className="space-y-2">
          <h3 className="text-[13px] font-semibold">Edit shared fields</h3>
          <p className="text-xs text-text-muted">
            {trackTitles.size} tracks selected. A field showing “Mixed” is left unchanged unless you edit it.
          </p>
          {EDITABLE_FIELDS.map((field) => {
            const mixed = shared.get(field.id) === null;
            const value = draft[field.id] ?? (mixed ? '' : (shared.get(field.id) ?? ''));
            return (
              <label key={field.id} className="flex items-center gap-2 text-[13px]">
                <span className="w-24 shrink-0 text-xs text-text-muted">{field.label}</span>
                <input
                  data-testid={`metadata-field-${field.id}`}
                  data-mixed={mixed ? 'true' : undefined}
                  value={value}
                  placeholder={mixed ? 'Mixed' : ''}
                  inputMode={field.numeric ? 'numeric' : undefined}
                  onChange={(event) => onChange(field.id, event.target.value)}
                  className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-[13px] text-text placeholder:text-text-muted"
                />
                {mixed ? <span className="text-[11px] text-text-muted">Mixed</span> : null}
              </label>
            );
          })}
        </div>

        <div className="min-h-0">
          {proposals ? (
            <BulkReview
              trackTitles={trackTitles}
              proposals={proposals}
              busy={busy}
              onAcceptTrack={onAcceptTrack}
              onAcceptAll={onAcceptAll}
              onDiscard={onDiscard}
            />
          ) : (
            <div className="rounded-md border border-border bg-surface px-3 py-4 text-[13px] text-text-muted">
              Edit the fields, use “Look up again” to review proposals, or close the dialog without saving.
            </div>
          )}
        </div>
      </div>

      {error ? (
        <p data-testid="metadata-error" role="alert" className="px-4 text-[13px] text-danger">
          {error}
        </p>
      ) : null}

      <footer className="flex flex-wrap gap-2 border-t border-border px-4 py-3">
        <button
          type="button"
          data-testid="bulk-lookup"
          disabled={busy || trackTitles.size === 0}
          onClick={onLookup}
          className="h-8 rounded-md border border-border px-3 text-[13px] hover:bg-selection disabled:opacity-40"
        >
          Look up again
        </button>
        <button
          type="button"
          data-testid="reset-to-file-tags"
          disabled={busy}
          onClick={onReset}
          className="h-8 rounded-md border border-border px-3 text-[13px] text-text-muted hover:bg-selection hover:text-text disabled:opacity-40"
        >
          Reset to file tags
        </button>
        <span className="flex-1" />
        <button
          type="button"
          data-testid="save-properties"
          disabled={busy || !dirty}
          onClick={onSave}
          className="h-8 rounded-md bg-brand px-3 text-[13px] font-medium text-brand-text hover:opacity-90 disabled:opacity-40"
        >
          Save
        </button>
      </footer>
    </>
  );
}

function TrackProposal({
  trackId,
  title,
  fields,
  busy,
  onAccept,
}: {
  trackId: number;
  title: string;
  fields: ProposalField[];
  busy: boolean;
  onAccept: (trackId: number, fields: MetadataField[]) => void;
}) {
  const [selected, setSelected] = useState<Set<MetadataField>>(
    () => new Set(fields.map((field) => field.field)),
  );

  return (
    <li data-testid={`bulk-review-${trackId}`} className="rounded-md border border-border p-2.5">
      <p className="truncate text-[13px] font-medium">{title}</p>
      {fields.length === 0 ? (
        <p className="text-xs text-text-muted">No new values.</p>
      ) : (
        <ul className="mt-1 space-y-0.5">
          {fields.map((field) => (
            <li key={field.field} className="flex items-center gap-2 text-xs">
              <input
                type="checkbox"
                aria-label={`Accept ${field.field} for ${title}`}
                checked={selected.has(field.field)}
                onChange={() =>
                  setSelected((previous) => {
                    const next = new Set(previous);
                    if (next.has(field.field)) next.delete(field.field);
                    else next.add(field.field);
                    return next;
                  })
                }
                className="size-3.5 accent-[var(--ut-brand)]"
              />
              <span className="w-16 shrink-0 text-text-muted">{field.field}</span>
              <span className="truncate">
                {field.current ?? '—'} → <span className="font-medium">{field.proposed}</span>
              </span>
            </li>
          ))}
        </ul>
      )}
      <button
        type="button"
        data-testid={`bulk-accept-${trackId}`}
        disabled={busy || selected.size === 0}
        onClick={() => onAccept(trackId, [...selected])}
        className="mt-2 h-7 rounded-md border border-border px-2 text-xs hover:bg-selection disabled:opacity-40"
      >
        Accept selected
      </button>
    </li>
  );
}

function BulkReview({
  trackTitles,
  proposals,
  busy,
  onAcceptTrack,
  onAcceptAll,
  onDiscard,
}: {
  trackTitles: Map<number, string>;
  proposals: BulkLookupResult[];
  busy: boolean;
  onAcceptTrack: (trackId: number, fields: MetadataField[]) => void;
  onAcceptAll: () => void;
  onDiscard: () => void;
}) {
  return (
    <section data-testid="bulk-review" aria-label="Proposed metadata for the selection" className="space-y-2">
      <div className="flex items-center gap-2">
        <h3 className="flex-1 text-[13px] font-semibold">Review proposals</h3>
        <button
          type="button"
          data-testid="bulk-accept-all"
          disabled={busy}
          onClick={onAcceptAll}
          className="h-7 rounded-md bg-brand px-2.5 text-xs font-medium text-brand-text hover:opacity-90 disabled:opacity-40"
        >
          Accept all
        </button>
        <button
          type="button"
          data-testid="bulk-discard"
          disabled={busy}
          onClick={onDiscard}
          className="h-7 rounded-md border border-border px-2.5 text-xs hover:bg-selection disabled:opacity-40"
        >
          Discard
        </button>
      </div>
      <ul className="space-y-2">
        {proposals.map((result) => (
          <TrackProposal
            key={result.trackId}
            trackId={result.trackId}
            title={trackTitles.get(result.trackId) ?? `Track ${result.trackId}`}
            fields={result.proposal?.fields ?? []}
            busy={busy}
            onAccept={onAcceptTrack}
          />
        ))}
      </ul>
      {proposals.some((result) => result.error !== null) ? (
        <p className="text-xs text-danger">Some tracks could not be looked up.</p>
      ) : null}
    </section>
  );
}
