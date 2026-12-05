import { z } from 'zod';
import { relativePathSchema } from './files.schema.ts';
import { trackSchema } from './track.schema.ts';

// ---------------------------------------------------------------------------
// Playlist contract. Track count and total duration are derived, never stored
// (FR-063). Deleting a playlist never deletes files (FR-060).
// ---------------------------------------------------------------------------

export const playlistNameSchema = z
  .string()
  .trim()
  .min(1, 'Playlist name is required')
  .max(200, 'Playlist name is too long');

export const playlistSummarySchema = z.object({
  id: z.number().int().positive(),
  name: z.string(),
  trackCount: z.number().int().nonnegative(),
  totalDurationMs: z.number().int().nonnegative(),
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type PlaylistSummary = z.infer<typeof playlistSummarySchema>;

export const playlistEntrySchema = z.object({
  id: z.number().int().positive(),
  position: z.number().int().nonnegative(),
  unavailable: z.boolean(),
  track: trackSchema.nullable(),
  /** Last known path of a file that disappeared, so the row can still be named. */
  unavailablePath: z.string().nullable().optional(),
});
export type PlaylistEntry = z.infer<typeof playlistEntrySchema>;

export const playlistSchema = playlistSummarySchema.extend({
  entries: z.array(playlistEntrySchema),
});
export type Playlist = z.infer<typeof playlistSchema>;

export const createPlaylistRequestSchema = z.object({ name: playlistNameSchema });
export type CreatePlaylistRequest = z.infer<typeof createPlaylistRequestSchema>;

export const renamePlaylistRequestSchema = z.object({ name: playlistNameSchema });
export type RenamePlaylistRequest = z.infer<typeof renamePlaylistRequestSchema>;

export const createPlaylistFromFolderRequestSchema = z.object({
  folder: relativePathSchema,
  name: playlistNameSchema.optional(),
});
export type CreatePlaylistFromFolderRequest = z.infer<typeof createPlaylistFromFolderRequestSchema>;

export const addPlaylistEntriesRequestSchema = z.object({
  trackIds: z.array(z.number().int().positive()).min(1, 'Choose at least one track'),
});
export type AddPlaylistEntriesRequest = z.infer<typeof addPlaylistEntriesRequestSchema>;

export const DUPLICATE_STRATEGIES = ['add', 'skip'] as const;
export type DuplicateStrategy = (typeof DUPLICATE_STRATEGIES)[number];
export const duplicateStrategySchema = z.enum(DUPLICATE_STRATEGIES);

/** `POST /playlists/:id/entries?duplicate=add|skip` (default: add). */
export const addPlaylistEntriesQuerySchema = z.object({
  duplicate: duplicateStrategySchema.default('add'),
});

export const removePlaylistEntriesRequestSchema = z.object({
  entryIds: z.array(z.number().int().positive()).min(1),
});
export type RemovePlaylistEntriesRequest = z.infer<typeof removePlaylistEntriesRequestSchema>;

export const reorderPlaylistEntriesRequestSchema = z.object({
  entryIds: z.array(z.number().int().positive()),
});
export type ReorderPlaylistEntriesRequest = z.infer<typeof reorderPlaylistEntriesRequestSchema>;

export const playlistIdParamSchema = z.object({
  playlistId: z.coerce.number<string>().int().positive(),
});
