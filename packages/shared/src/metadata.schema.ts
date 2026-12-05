import { z } from 'zod';

// ---------------------------------------------------------------------------
// Metadata enrichment contract (FR-051, FR-071–076, Principle V).
// Providers propose text fields only — artwork is never requested, returned or
// stored (constitution II). Proposals are ephemeral until the owner accepts.
// ---------------------------------------------------------------------------

/** Editable metadata fields, per data-model.md TrackField.field. */
export const METADATA_FIELDS = [
  'title',
  'artist',
  'album',
  'albumArtist',
  'trackNo',
  'discNo',
  'year',
  'genre',
  'composer',
  'comment',
] as const;
export type MetadataField = (typeof METADATA_FIELDS)[number];

export const metadataFieldSchema = z.enum(METADATA_FIELDS);

/** Values are strings; numeric fields are normalised when written. */
export const metadataPatchSchema = z.object({
  title: z.string().max(500).nullable().optional(),
  artist: z.string().max(500).nullable().optional(),
  album: z.string().max(500).nullable().optional(),
  albumArtist: z.string().max(500).nullable().optional(),
  trackNo: z.string().max(20).nullable().optional(),
  discNo: z.string().max(20).nullable().optional(),
  year: z.string().max(10).nullable().optional(),
  genre: z.string().max(200).nullable().optional(),
  composer: z.string().max(500).nullable().optional(),
  comment: z.string().max(2000).nullable().optional(),
});
export type MetadataPatch = z.infer<typeof metadataPatchSchema>;

/** Where a displayed/overridden value came from (data-model.md TrackField.source). */
export const FIELD_SOURCES = ['tag', 'auto', 'lookup', 'ai', 'manual'] as const;
export type FieldSource = (typeof FIELD_SOURCES)[number];
export const fieldSourceSchema = z.enum(FIELD_SOURCES);

export const trackFieldViewSchema = z.object({
  field: metadataFieldSchema,
  value: z.string(),
  source: fieldSourceSchema,
});
export type TrackFieldView = z.infer<typeof trackFieldViewSchema>;

export const proposalFieldSchema = z.object({
  field: metadataFieldSchema,
  current: z.string().nullable(),
  proposed: z.string(),
  source: fieldSourceSchema,
  accepted: z.boolean().default(false),
});
export type ProposalField = z.infer<typeof proposalFieldSchema>;

export const lookupProposalSchema = z.object({
  fields: z.array(proposalFieldSchema),
});
export type LookupProposal = z.infer<typeof lookupProposalSchema>;

export const aiProposalSchema = lookupProposalSchema.extend({
  explanation: z.string(),
});
export type AiProposal = z.infer<typeof aiProposalSchema>;

export const bulkMetadataPatchSchema = z.object({
  trackIds: z.array(z.number().int().positive()).min(1),
  fields: metadataPatchSchema,
});
export type BulkMetadataPatch = z.infer<typeof bulkMetadataPatchSchema>;

export const bulkLookupRequestSchema = z.object({
  trackIds: z.array(z.number().int().positive()).min(1),
});
export type BulkLookupRequest = z.infer<typeof bulkLookupRequestSchema>;

export const bulkLookupResultSchema = z.object({
  trackId: z.number().int().positive(),
  proposal: lookupProposalSchema.nullable(),
  error: z.string().nullable(),
});
export type BulkLookupResult = z.infer<typeof bulkLookupResultSchema>;

export const aiLookupRequestSchema = z.object({
  hint: z.string().trim().max(500).optional(),
});
export type AiLookupRequest = z.infer<typeof aiLookupRequestSchema>;

export const acceptProposalRequestSchema = z.object({
  fields: z.array(metadataFieldSchema).min(1),
});
export type AcceptProposalRequest = z.infer<typeof acceptProposalRequestSchema>;

export const providerTestResultSchema = z.object({
  ok: z.boolean(),
  message: z.string().nullable(),
});
export type ProviderTestResult = z.infer<typeof providerTestResultSchema>;
