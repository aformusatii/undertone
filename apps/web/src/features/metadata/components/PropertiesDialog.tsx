import {
  type FieldSource,
  METADATA_FIELDS,
  type MetadataField,
  type MetadataPatch,
  type ProposalField,
  type TrackProperties,
} from '@app/shared';
import { useQueries, useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { settingsQueryOptions } from '@/features/settings/api/settings.queries.ts';
import { ApiError } from '@/lib/api-client.ts';
import { formatTime } from '@/player/audio-engine.ts';
import {
  acceptProposalRequest,
  askAiRequest,
  bulkLookupRequest,
  lookupRequest,
  saveBulkMetadataRequest,
  saveMetadataRequest,
  trackPropertiesQueryOptions,
  useInvalidateMetadata,
} from '../api/metadata.queries.ts';
import { EDITABLE_FIELDS, SOURCE_LABEL, sourceClass } from '../fields.ts';
import { AskAiButton } from './AskAiButton.tsx';
import { BulkEditDialog } from './BulkEditDialog.tsx';
import { ReviewPanel } from './ReviewPanel.tsx';

type ProposalState = {
  trackId: number;
  fields: ProposalField[];
  explanation?: string;
  source: 'lookup' | 'ai';
};

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.message;
  return error instanceof Error ? error.message : 'Something went wrong.';
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  const units = ['KB', 'MB', 'GB'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit++;
  }
  return `${value.toFixed(value < 10 ? 1 : 0)} ${units[unit]}`;
}

function formatDate(value: string | null): string {
  if (value === null) return '—';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '—' : date.toLocaleString();
}

function parentFolder(path: string, name: string): string {
  return path.slice(0, Math.max(0, path.length - name.length - 1));
}

/**
 * Properties (US7#1–#8, ux.md §5): a panel that slides in from the right on
 * desktop and covers the phone content, always stopping above the player bar.
 * Metadata edits are stored in the app; the file pane is read-only and no
 * artwork is shown anywhere.
 */
export function PropertiesDialog({
  open,
  onOpenChange,
  trackIds,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  trackIds: number[];
}) {
  const queries = useQueries({
    queries: trackIds.map((trackId) => trackPropertiesQueryOptions(trackId)),
  });
  const settings = useQuery(settingsQueryOptions);
  const invalidate = useInvalidateMetadata();

  const [draft, setDraft] = useState<Partial<Record<MetadataField, string>>>({});
  const [proposal, setProposal] = useState<ProposalState | null>(null);
  const [bulkProposals, setBulkProposals] = useState<Awaited<ReturnType<typeof bulkLookupRequest>> | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signature = trackIds.join(',');
  // A new selection starts with a clean form and no stale review.
  // biome-ignore lint/correctness/useExhaustiveDependencies: keyed by the selection signature.
  useEffect(() => {
    setDraft({});
    setProposal(null);
    setBulkProposals(null);
    setBusy(false);
    setError(null);
  }, [signature, open]);

  const properties = queries
    .map((query) => query.data)
    .filter((entry): entry is TrackProperties => entry !== undefined);
  const loading = trackIds.length === 0 || queries.some((query) => query.isPending);
  const loadError = queries.find((query) => query.isError)?.error ?? null;

  const isBulk = trackIds.length > 1;
  const titles = new Map(properties.map((entry) => [entry.track.id, entry.track.title]));
  const single = !isBulk ? properties[0] : undefined;

  const shared = new Map<MetadataField, string | null>();
  for (const field of EDITABLE_FIELDS) {
    const values = properties.map(
      (entry) => entry.fields.find((item) => item.field === field.id)?.value ?? '',
    );
    const first = values[0] ?? '';
    shared.set(field.id, values.every((value) => value === first) ? first : null);
  }

  const dirty = Object.keys(draft).length > 0;
  const aiConfigured = Boolean(
    settings.data?.ai.hasApiKey && settings.data.ai.baseUrl && settings.data.ai.model,
  );

  function patchFromDraft(): MetadataPatch {
    const patch: MetadataPatch = {};
    for (const field of METADATA_FIELDS) {
      const value = draft[field];
      if (value !== undefined) patch[field] = value;
    }
    return patch;
  }

  async function save(): Promise<void> {
    if (!dirty || busy) return;
    setBusy(true);
    setError(null);
    try {
      const patch = patchFromDraft();
      if (isBulk) await saveBulkMetadataRequest(trackIds, patch);
      else await saveMetadataRequest(trackIds[0] as number, patch);
      await invalidate();
      setDraft({});
      toast(isBulk ? `Updated ${trackIds.length} tracks.` : 'Metadata saved.');
      onOpenChange(false);
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function reset(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const patch: MetadataPatch = {};
      for (const field of METADATA_FIELDS) patch[field] = null;
      if (isBulk) await saveBulkMetadataRequest(trackIds, patch);
      else await saveMetadataRequest(trackIds[0] as number, patch);
      await invalidate();
      setDraft({});
      toast('Reset to file tags.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function lookup(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      if (isBulk) {
        setBulkProposals(await bulkLookupRequest(trackIds));
      } else {
        const result = await lookupRequest(trackIds[0] as number);
        setProposal({ trackId: trackIds[0] as number, fields: result.fields, source: 'lookup' });
      }
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function askAi(hint: string): Promise<void> {
    if (busy || isBulk) return;
    setBusy(true);
    setError(null);
    try {
      const result = await askAiRequest(trackIds[0] as number, hint);
      setProposal({
        trackId: trackIds[0] as number,
        fields: result.fields,
        explanation: result.explanation,
        source: 'ai',
      });
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function accept(trackId: number, fields: MetadataField[]): Promise<void> {
    setBusy(true);
    setError(null);
    try {
      await acceptProposalRequest(trackId, fields);
      await invalidate();
      setProposal(null);
      setDraft({});
      setBulkProposals((current) => {
        const next = current?.filter((entry) => entry.trackId !== trackId) ?? null;
        return next !== null && next.length > 0 ? next : null;
      });
      toast('Proposal accepted.');
    } catch (caught) {
      setError(errorMessage(caught));
    } finally {
      setBusy(false);
    }
  }

  async function acceptAllBulk(): Promise<void> {
    for (const entry of [...(bulkProposals ?? [])]) {
      if (entry.proposal)
        await accept(
          entry.trackId,
          entry.proposal.fields.map((field) => field.field),
        );
    }
  }

  const file = single?.file;

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogPrimitive.Portal>
        <div data-slot="dialog-overlay" className="pointer-events-none fixed inset-0 z-50 bg-black/10" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-slot="dialog-content"
          data-testid="properties-dialog"
          onFocusOutside={(event) => {
            // A dropdown restores focus to its trigger after selecting
            // Properties; that is not "clicked outside". The keyboard still
            // reaches the player bar and Escape closes the panel.
            event.preventDefault();
          }}
          onInteractOutside={(event) => {
            // Using the player bar keeps the panel open (constitution VIII).
            if ((event.target as Element | null)?.closest?.('[data-testid="player-bar"]')) {
              event.preventDefault();
            }
          }}
          className="fixed top-0 right-0 z-50 flex h-[calc(100dvh-var(--ut-player-bar-offset))] w-full max-w-3xl flex-col overflow-hidden border-l border-border bg-surface text-text outline-none"
        >
          <header className="flex items-center gap-2 border-b border-border px-4 py-3">
            <div className="min-w-0 flex-1">
              <DialogPrimitive.Title className="truncate text-sm font-semibold">
                {isBulk ? `Properties · ${trackIds.length} tracks` : 'Properties'}
              </DialogPrimitive.Title>
              <p className="truncate text-xs text-text-muted">
                {isBulk ? 'Bulk edit shared metadata' : (single?.track.title ?? 'Loading…')}
              </p>
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Close properties"
                className="inline-flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </header>

          {loading ? (
            <div role="status" aria-label="Loading properties" className="flex-1 animate-pulse bg-surface" />
          ) : loadError ? (
            <p role="alert" className="px-4 py-6 text-[13px] text-danger">
              {errorMessage(loadError)}
            </p>
          ) : proposal ? (
            <>
              {error ? (
                <p data-testid="metadata-error" role="alert" className="px-4 pt-3 text-[13px] text-danger">
                  {error}
                </p>
              ) : null}
              <ReviewPanel
                fields={proposal.fields}
                explanation={proposal.explanation}
                busy={busy}
                source={proposal.source}
                onAccept={(fields) => void accept(proposal.trackId, fields)}
                onDiscard={() => setProposal(null)}
              />
            </>
          ) : isBulk ? (
            <BulkEditDialog
              trackTitles={titles}
              shared={shared}
              draft={draft}
              onChange={(field, value) => setDraft((previous) => ({ ...previous, [field]: value }))}
              busy={busy}
              error={error}
              proposals={bulkProposals}
              onSave={() => void save()}
              onReset={() => void reset()}
              onLookup={() => void lookup()}
              onAcceptTrack={(trackId, fields) => void accept(trackId, fields)}
              onAcceptAll={() => void acceptAllBulk()}
              onDiscard={() => setBulkProposals(null)}
            />
          ) : (
            <>
              <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 overflow-y-auto px-4 py-3 md:grid-cols-[minmax(0,1fr)_17rem]">
                <section aria-label="Metadata" data-testid="properties-metadata" className="space-y-2">
                  {EDITABLE_FIELDS.map((field) => {
                    const view = single?.fields.find((entry) => entry.field === field.id);
                    const source: FieldSource = view?.source ?? 'tag';
                    return (
                      <label key={field.id} className="flex items-center gap-2 text-[13px]">
                        <span className="w-24 shrink-0 text-xs text-text-muted">{field.label}</span>
                        <input
                          data-testid={`metadata-field-${field.id}`}
                          value={draft[field.id] ?? view?.value ?? ''}
                          inputMode={field.numeric ? 'numeric' : undefined}
                          onChange={(event) =>
                            setDraft((previous) => ({ ...previous, [field.id]: event.target.value }))
                          }
                          className="h-8 min-w-0 flex-1 rounded-md border border-border bg-surface px-2 text-[13px] text-text"
                        />
                        <span
                          data-testid={`source-${field.id}`}
                          data-source={source}
                          className={`w-14 rounded-full border px-1.5 py-0.5 text-center text-[10px] ${sourceClass(source)}`}
                        >
                          {SOURCE_LABEL[source]}
                        </span>
                      </label>
                    );
                  })}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      data-testid="lookup-button"
                      disabled={busy}
                      onClick={() => void lookup()}
                      className="h-8 rounded-md border border-border px-2.5 text-[13px] hover:bg-selection disabled:opacity-40"
                    >
                      Look up again
                    </button>
                    <AskAiButton configured={aiConfigured} busy={busy} onAsk={(hint) => void askAi(hint)} />
                  </div>
                </section>

                <aside
                  aria-label="File information"
                  data-testid="properties-file"
                  className="space-y-1 rounded-md border border-border bg-surface p-2.5 text-xs"
                >
                  <h3 className="text-[13px] font-semibold">File</h3>
                  <dl className="space-y-1">
                    <div>
                      <dt className="text-text-muted">Path</dt>
                      <dd className="break-all">{file?.path}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Size</dt>
                      <dd className="tabular-nums">{file ? formatBytes(file.size) : '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Format</dt>
                      <dd>{file?.format ?? '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Bitrate</dt>
                      <dd className="tabular-nums">{file?.bitrateKbps ? `${file.bitrateKbps} kbps` : '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Sample rate</dt>
                      <dd className="tabular-nums">{file?.sampleRate ? `${file.sampleRate} Hz` : '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Duration</dt>
                      <dd className="tabular-nums">{file ? formatTime(file.durationMs) : '—'}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Added</dt>
                      <dd>{formatDate(file?.addedAt ?? null)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Modified</dt>
                      <dd>{formatDate(file?.modifiedAt ?? null)}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Play count</dt>
                      <dd className="tabular-nums">{file?.playCount ?? 0}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-text-muted">Last played</dt>
                      <dd>{formatDate(file?.lastPlayedAt ?? null)}</dd>
                    </div>
                  </dl>
                  {single ? (
                    <Link
                      to="/files/$"
                      params={{ _splat: parentFolder(single.track.path, single.track.name) }}
                      onClick={() => onOpenChange(false)}
                      className="mt-2 inline-block text-brand underline underline-offset-2"
                    >
                      Show in folder
                    </Link>
                  ) : null}
                </aside>
              </div>

              {error ? (
                <p data-testid="metadata-error" role="alert" className="px-4 text-[13px] text-danger">
                  {error}
                </p>
              ) : null}

              <footer className="flex flex-wrap gap-2 border-t border-border px-4 py-3">
                <button
                  type="button"
                  data-testid="reset-to-file-tags"
                  disabled={busy}
                  onClick={() => void reset()}
                  className="h-8 rounded-md border border-border px-3 text-[13px] text-text-muted hover:bg-selection hover:text-text disabled:opacity-40"
                >
                  Reset to file tags
                </button>
                <span className="flex-1" />
                <button
                  type="button"
                  onClick={() => onOpenChange(false)}
                  className="h-8 rounded-md border border-border px-3 text-[13px] hover:bg-selection"
                >
                  Close
                </button>
                <button
                  type="button"
                  data-testid="save-properties"
                  disabled={busy || !dirty}
                  onClick={() => void save()}
                  className="h-8 rounded-md bg-brand px-3 text-[13px] font-medium text-brand-text hover:opacity-90 disabled:opacity-40"
                >
                  Save
                </button>
              </footer>
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
