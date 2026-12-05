import { z } from 'zod';
import { trackSchema } from './track.schema.ts';

// ---------------------------------------------------------------------------
// Files and folders contract. Paths are relative to MUSIC_DIR, POSIX-style
// ("" = the music root). The shared validation here is the first line of
// defence; the API re-checks and resolves every path with lib/path-safety.ts.
// ---------------------------------------------------------------------------

/** Rejects `..` segments, absolute paths, NUL and Windows separators. */
export const relativePathSchema = z
  .string()
  .trim()
  .refine((value) => !value.includes('\0'), 'Paths cannot contain a NUL character')
  .refine((value) => !value.startsWith('/') && !/^[a-zA-Z]:/.test(value), 'Path must be relative')
  .refine(
    (value) => value.split('/').every((segment) => segment !== '..' && segment !== '.'),
    'Path cannot contain "." or ".." segments',
  )
  .refine((value) => !value.includes('\\'), 'Use "/" as the path separator');

/** A single file or folder name inside a folder. No separators, no traversal. */
export const pathNameSchema = z
  .string()
  .trim()
  .min(1, 'Name is required')
  .max(255, 'Name is too long')
  .refine((value) => !value.includes('\0'), 'Names cannot contain a NUL character')
  .refine((value) => !value.includes('/') && !value.includes('\\'), 'Names cannot contain a path separator')
  .refine((value) => value !== '.' && value !== '..' && !value.includes('..'), 'Names cannot contain ".."');

export const CONFLICT_STRATEGIES = ['replace', 'keepBoth', 'skip'] as const;
export type ConflictStrategy = (typeof CONFLICT_STRATEGIES)[number];
export const conflictStrategySchema = z.enum(CONFLICT_STRATEGIES);

export const folderEntrySchema = z.object({
  name: z.string(),
  path: z.string(),
  trackCount: z.number().int().nonnegative().optional(),
});
export type FolderEntry = z.infer<typeof folderEntrySchema>;

export type FolderTree = {
  name: string;
  path: string;
  children?: FolderTree[];
};

export const folderTreeSchema: z.ZodType<FolderTree> = z.lazy(() =>
  z.object({
    name: z.string(),
    path: z.string(),
    children: z.array(folderTreeSchema).optional(),
  }),
);

export const BULK_ITEM_STATUSES = ['done', 'failed', 'skipped'] as const;
export type BulkItemStatus = (typeof BULK_ITEM_STATUSES)[number];

export const bulkItemSchema = z.object({
  path: z.string(),
  status: z.enum(BULK_ITEM_STATUSES),
  reason: z.string().nullable().optional(),
  /** Destination after a successful move (used by Undo). */
  to: z.string().optional(),
});
export type BulkItem = z.infer<typeof bulkItemSchema>;

export const bulkResultSchema = z.object({ items: z.array(bulkItemSchema) });
export type BulkResult = z.infer<typeof bulkResultSchema>;

export const operationResultSchema = z.object({
  ok: z.boolean(),
  message: z.string().nullable().optional(),
  /** Where the item ended up (a rename may auto-suffix on conflict). */
  path: z.string().optional(),
});
export type OperationResult = z.infer<typeof operationResultSchema>;

export const createFolderRequestSchema = z.object({
  path: relativePathSchema.default(''),
  name: pathNameSchema,
});
export type CreateFolderRequest = z.infer<typeof createFolderRequestSchema>;

export const renameRequestSchema = z.object({
  path: relativePathSchema.refine((value) => value !== '', 'Choose a file or folder to rename'),
  newName: pathNameSchema,
  conflict: conflictStrategySchema.optional(),
});
export type RenameRequest = z.infer<typeof renameRequestSchema>;

export const moveRequestSchema = z.object({
  items: z.array(relativePathSchema.min(1)).min(1, 'Choose at least one item to move'),
  destination: relativePathSchema,
  conflict: conflictStrategySchema.optional(),
});
export type MoveRequest = z.infer<typeof moveRequestSchema>;

export const deletePreviewRequestSchema = z.object({
  paths: z.array(relativePathSchema.min(1)).min(1, 'Choose at least one item'),
});
export type DeletePreviewRequest = z.infer<typeof deletePreviewRequestSchema>;

export const deleteRequestSchema = deletePreviewRequestSchema;
export type DeleteRequest = z.infer<typeof deleteRequestSchema>;

export const deletePreviewSchema = z.object({
  files: z.number().int().nonnegative(),
  folders: z.number().int().nonnegative(),
});
export type DeletePreview = z.infer<typeof deletePreviewSchema>;

/** The non-file fields of a multipart upload (the files themselves are binary). */
export const uploadRequestSchema = z.object({
  destination: relativePathSchema.default(''),
  conflict: conflictStrategySchema.optional(),
});
export type UploadRequest = z.infer<typeof uploadRequestSchema>;

/** Query string of `GET /api/files`: "" is the music root. */
export const folderQuerySchema = z.object({
  path: relativePathSchema.default(''),
});
export type FolderQuery = z.infer<typeof folderQuerySchema>;

// The folder listing reuses the Track projection (dependency: files -> track).
export const folderListSchema = z.object({
  path: z.string(),
  parent: z.string().nullable(),
  folders: z.array(folderEntrySchema),
  files: z.array(trackSchema),
});
export type FolderList = z.infer<typeof folderListSchema>;
