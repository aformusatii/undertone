import { z } from 'zod';
import { trackFieldViewSchema } from './metadata.schema.ts';
import { SORT_DIRECTIONS, type SortDirection } from './pagination.schema.ts';

// ---------------------------------------------------------------------------
// Track contract. `Track` carries the EFFECTIVE display values (manual edit ->
// accepted lookup/AI -> automatic lookup -> tag -> file name, FR-051), so list
// views never need to resolve precedence themselves.
// ---------------------------------------------------------------------------

export const TRACK_SORT_FIELDS = [
  'title',
  'artist',
  'album',
  'albumArtist',
  'trackNo',
  'discNo',
  'year',
  'genre',
  'composer',
  'duration',
  'format',
  'bitrate',
  'sampleRate',
  'fileSize',
  'fileName',
  'folder',
  'dateAdded',
  'dateModified',
  'playCount',
  'lastPlayed',
] as const;
export type TrackSortField = (typeof TRACK_SORT_FIELDS)[number];
export const trackSortFieldSchema = z.enum(TRACK_SORT_FIELDS);

export const TRACK_PAGE_SIZES = [10, 25, 50, 100] as const;
export const TRACK_LIST_DEFAULTS = {
  page: 1,
  pageSize: 50,
  sortBy: 'title',
  sortDir: 'asc',
} as const satisfies {
  page: number;
  pageSize: (typeof TRACK_PAGE_SIZES)[number];
  sortBy: TrackSortField;
  sortDir: 'asc' | 'desc';
};

export const trackSchema = z.object({
  id: z.number().int().positive(),
  path: z.string(),
  name: z.string(),
  format: z.string(),
  durationMs: z.number().int().nonnegative(),
  size: z.number().int().nonnegative().optional(),
  bitrateKbps: z.number().int().nonnegative().nullable().optional(),
  sampleRate: z.number().int().nonnegative().nullable().optional(),
  title: z.string(),
  artist: z.string().nullable().optional(),
  album: z.string().nullable().optional(),
  albumArtist: z.string().nullable().optional(),
  trackNo: z.number().int().nullable().optional(),
  discNo: z.number().int().nullable().optional(),
  year: z.number().int().nullable().optional(),
  genre: z.string().nullable().optional(),
  composer: z.string().nullable().optional(),
  playCount: z.number().int().nonnegative().optional(),
  lastPlayedAt: z.string().nullable().optional(),
  addedAt: z.string(),
  modifiedAt: z.string(),
});
export type Track = z.infer<typeof trackSchema>;

const pageSchema = z.coerce.number<unknown>().int().min(1, 'Page must be 1 or greater');
const pageSizeSchema = z.coerce
  .number<unknown>()
  .pipe(z.literal(TRACK_PAGE_SIZES, { error: `Page size must be one of ${TRACK_PAGE_SIZES.join(', ')}` }));

const optionalText = z.string().trim().max(500).optional();

export const trackListQuerySchema = z.object({
  q: optionalText,
  artist: optionalText,
  album: optionalText,
  genre: optionalText,
  folder: optionalText,
  page: pageSchema.default(TRACK_LIST_DEFAULTS.page),
  pageSize: pageSizeSchema.default(TRACK_LIST_DEFAULTS.pageSize),
  sortBy: trackSortFieldSchema.default(TRACK_LIST_DEFAULTS.sortBy),
  sortDir: z.enum(SORT_DIRECTIONS).default(TRACK_LIST_DEFAULTS.sortDir),
});
export type TrackListQuery = {
  q?: string;
  artist?: string;
  album?: string;
  genre?: string;
  folder?: string;
  page: number;
  pageSize: (typeof TRACK_PAGE_SIZES)[number];
  sortBy: TrackSortField;
  sortDir: SortDirection;
};

/** Forgiving twin for TanStack Router: bad values in a hand-edited URL fall back. */
export const trackListSearchSchema = z.object({
  q: z.string().optional().catch(undefined),
  artist: z.string().optional().catch(undefined),
  album: z.string().optional().catch(undefined),
  genre: z.string().optional().catch(undefined),
  folder: z.string().optional().catch(undefined),
  page: pageSchema.catch(TRACK_LIST_DEFAULTS.page).default(TRACK_LIST_DEFAULTS.page),
  pageSize: pageSizeSchema.catch(TRACK_LIST_DEFAULTS.pageSize).default(TRACK_LIST_DEFAULTS.pageSize),
  sortBy: trackSortFieldSchema.catch(TRACK_LIST_DEFAULTS.sortBy).default(TRACK_LIST_DEFAULTS.sortBy),
  sortDir: z.enum(SORT_DIRECTIONS).catch(TRACK_LIST_DEFAULTS.sortDir).default(TRACK_LIST_DEFAULTS.sortDir),
});

export const searchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Type something to search for').max(200),
  limit: z.coerce.number<unknown>().int().min(1).max(500).default(50),
});
export type SearchQuery = z.infer<typeof searchQuerySchema>;

export const searchResultSchema = z.object({
  data: z.array(trackSchema),
  total: z.number().int().nonnegative(),
});
export type SearchResult = z.infer<typeof searchResultSchema>;

export const trackFileInfoSchema = z.object({
  path: z.string(),
  size: z.number().int().nonnegative(),
  format: z.string(),
  bitrateKbps: z.number().int().nullable(),
  sampleRate: z.number().int().nullable(),
  durationMs: z.number().int().nonnegative(),
  addedAt: z.string(),
  modifiedAt: z.string(),
  playCount: z.number().int().nonnegative(),
  lastPlayedAt: z.string().nullable(),
});
export type TrackFileInfo = z.infer<typeof trackFileInfoSchema>;

export const trackPropertiesSchema = z.object({
  track: trackSchema,
  fields: z.array(trackFieldViewSchema),
  file: trackFileInfoSchema,
});
export type TrackProperties = z.infer<typeof trackPropertiesSchema>;

/** Route param `:trackId` — arrives as a string. */
export const trackIdParamSchema = z.object({
  trackId: z.coerce.number<string>().int().positive(),
});
