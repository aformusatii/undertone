import { METADATA_FIELDS, type MetadataField } from '@app/shared';

/**
 * Metadata provider interface (research.md §8, FR-073, Principle V).
 *
 * A provider proposes **text metadata only**. There is deliberately no artwork
 * field anywhere in this contract: artwork is never requested, returned or
 * stored (constitution II), even when a service offers it.
 *
 * The registry is only a thin ordering layer over the configured providers:
 * Settings decides enable/disable and order, and nothing here talks to the
 * network by itself.
 */

export type ProviderKind = 'metadata' | 'ai';

/** What a provider may use to identify a track. Text fields only. */
export type LookupInput = {
  title: string;
  artist: string | null;
  album: string | null;
  fileName: string;
  durationMs: number;
};

/** One proposed field. Empty values are dropped before this leaves a provider. */
export type FieldProposalValue = { field: MetadataField; value: string };

export type ProviderTestResult = { ok: boolean; message: string | null };

export interface MetadataProvider {
  readonly id: string;
  readonly kind: ProviderKind;
  lookup(input: LookupInput): Promise<FieldProposalValue[]>;
  test(): Promise<ProviderTestResult>;
}

/** A provider call failed (network, timeout, bad response). */
export class ProviderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ProviderError';
  }
}

export type ProviderConfigLike = {
  providerId: string;
  enabled: boolean;
  order: number;
};

/** Field names a proposal may carry; anything else is discarded. */
const METADATA_FIELD_SET: ReadonlySet<string> = new Set(METADATA_FIELDS);

export function isMetadataField(value: string): value is MetadataField {
  return METADATA_FIELD_SET.has(value);
}

const NUMERIC_FIELDS: ReadonlySet<MetadataField> = new Set(['trackNo', 'discNo', 'year']);

/**
 * Normalises a provider's raw text: trim, collapse whitespace, keep numbers as
 * digits and never let a proposal exceed the field limits in the shared schema.
 * `artwork`, `cover` and any unknown key are rejected rather than stored.
 */
export function normalizeProposal(field: MetadataField, raw: unknown): string | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let value = String(raw).replace(/\s+/g, ' ').trim();
  if (value === '') return null;
  if (NUMERIC_FIELDS.has(field)) {
    const digits = value.match(/\d{1,6}/)?.[0];
    if (digits === undefined) return null;
    value = String(Number.parseInt(digits, 10));
  }
  const limit = field === 'comment' ? 2_000 : 500;
  return value.slice(0, limit);
}

/**
 * Filters a provider's object-shaped answer down to allowed, non-empty text
 * fields. Used by the AI client before anything is cached or shown.
 */
export function normalizeProposalFields(raw: Record<string, unknown>): FieldProposalValue[] {
  const fields: FieldProposalValue[] = [];
  for (const [key, value] of Object.entries(raw)) {
    if (!isMetadataField(key)) continue;
    const normalised = normalizeProposal(key, value);
    if (normalised !== null) fields.push({ field: key, value: normalised });
  }
  return fields;
}

/**
 * The providers that are enabled in Settings, in their configured order.
 * A provider without a config row is not enabled (defaults live in the DB).
 */
export function orderedProviders(
  providers: readonly MetadataProvider[],
  configs: readonly ProviderConfigLike[],
): MetadataProvider[] {
  const byId = new Map(providers.map((provider) => [provider.id, provider]));
  return configs
    .map((config, index) => ({ config, provider: byId.get(config.providerId), index }))
    .filter((entry) => entry.config.enabled && entry.provider !== undefined)
    .sort((a, b) => a.config.order - b.config.order || a.index - b.index)
    .map((entry) => entry.provider as MetadataProvider);
}

/** First non-empty proposal per field wins, in provider order. */
export function mergeProviderFields(groups: readonly FieldProposalValue[][]): FieldProposalValue[] {
  const merged = new Map<MetadataField, string>();
  for (const group of groups) {
    for (const proposal of group) {
      if (!merged.has(proposal.field) && proposal.value !== '') {
        merged.set(proposal.field, proposal.value);
      }
    }
  }
  return METADATA_FIELDS.filter((field) => merged.has(field)).map((field) => ({
    field,
    value: merged.get(field) as string,
  }));
}
