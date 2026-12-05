import { z } from 'zod';

// ---------------------------------------------------------------------------
// Internet radio contract. Stations never appear in track lists, the library,
// search, playlists or the queue (FR-082).
// ---------------------------------------------------------------------------

/** `http(s)://` only; resolving .m3u/.pls happens server-side at add time. */
export const radioUrlSchema = z
  .string()
  .trim()
  .min(1, 'Stream URL is required')
  .max(2000, 'Stream URL is too long')
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'http:' || url.protocol === 'https:';
    } catch {
      return false;
    }
  }, 'Enter an http:// or https:// stream URL');

export const radioStationNameSchema = z
  .string()
  .trim()
  .min(1, 'Station name is required')
  .max(200, 'Station name is too long');

export const radioStationSchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  url: z.string(),
  directoryId: z.string().nullable().optional(),
  note: z.string().nullable().optional(),
  genreTags: z.array(z.string()).optional(),
  country: z.string().nullable().optional(),
  codec: z.string().nullable().optional(),
  bitrateKbps: z.number().int().nullable().optional(),
  position: z.number().int().nonnegative(),
  addedAt: z.string(),
});
export type RadioStation = z.infer<typeof radioStationSchema>;

export const radioDirectoryEntrySchema = z.object({
  directoryId: z.string().optional(),
  name: z.string(),
  url: z.string(),
  country: z.string().nullable().optional(),
  genreTags: z.array(z.string()).optional(),
  codec: z.string().nullable().optional(),
  bitrateKbps: z.number().int().nullable().optional(),
});
export type RadioDirectoryEntry = z.infer<typeof radioDirectoryEntrySchema>;

export const radioDirectoryResultSchema = z.object({
  data: z.array(radioDirectoryEntrySchema),
});
export type RadioDirectoryResult = z.infer<typeof radioDirectoryResultSchema>;

export const createStationRequestSchema = z.object({
  name: radioStationNameSchema,
  url: radioUrlSchema,
  note: z.string().trim().max(500).optional(),
  check: z.boolean().default(true),
  // Directory fields copied when a station is added from search results.
  directoryId: z.string().trim().max(200).optional(),
  country: z.string().trim().max(200).optional(),
  genreTags: z.array(z.string().trim().max(100)).max(50).optional(),
  codec: z.string().trim().max(50).optional(),
  bitrateKbps: z.number().int().nonnegative().max(100_000).nullable().optional(),
});
export type CreateStationRequest = z.infer<typeof createStationRequestSchema>;

export const updateStationRequestSchema = z.object({
  name: radioStationNameSchema.optional(),
  url: radioUrlSchema.optional(),
  note: z.string().trim().max(500).nullable().optional(),
});
export type UpdateStationRequest = z.infer<typeof updateStationRequestSchema>;

export const checkStationRequestSchema = z.object({ url: radioUrlSchema });
export type CheckStationRequest = z.infer<typeof checkStationRequestSchema>;

/** Previewing an unsaved directory result uses the same URL rule. */
export const radioPreviewQuerySchema = z.object({ url: radioUrlSchema });

export const checkStationResultSchema = z.object({
  ok: z.boolean(),
  resolvedUrl: z.string().nullable(),
  message: z.string().nullable(),
});
export type CheckStationResult = z.infer<typeof checkStationResultSchema>;

export const reorderStationsRequestSchema = z.object({
  stationIds: z.array(z.number().int().positive()),
});
export type ReorderStationsRequest = z.infer<typeof reorderStationsRequestSchema>;

export const radioDirectoryQuerySchema = z.object({
  q: z.string().trim().optional(),
  tag: z.string().trim().optional(),
  country: z.string().trim().optional(),
  language: z.string().trim().optional(),
  limit: z.coerce.number<unknown>().int().min(1).max(200).default(50),
});
export type RadioDirectoryQuery = z.infer<typeof radioDirectoryQuerySchema>;

export const nowPlayingSchema = z.object({
  title: z.string().nullable(),
  updatedAt: z.string().nullable(),
});
export type NowPlaying = z.infer<typeof nowPlayingSchema>;

export const stationIdParamSchema = z.object({
  stationId: z.coerce.number<string>().int().positive(),
});
