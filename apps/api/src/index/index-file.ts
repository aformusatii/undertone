import type { Db } from '../db/client.ts';
import { indexFile } from './scanner.ts';

/**
 * A single-file indexing pass used by uploads (US4, FR-033): the library row,
 * tags and search text appear the moment the file lands, without waiting for
 * the watcher or a manual rescan.
 *
 * US7 supplies the auto-lookup hook here. It stays unset until then, so an
 * upload never triggers a metadata lookup (let alone AI) on its own: automatic
 * lookup only fills empty fields and is configured in Settings.
 */
export type AutoLookupHook = (db: Db, musicDir: string, trackId: number) => Promise<void>;

export async function indexUploadedFile(
  db: Db,
  musicDir: string,
  relativePath: string,
  options: { autoLookup?: AutoLookupHook } = {},
): Promise<{ status: 'added' | 'updated' | 'unchanged'; trackId: number | null }> {
  const result = await indexFile(db, musicDir, relativePath);
  if (result.trackId !== null && options.autoLookup) {
    // A lookup failure must never turn a successful upload into a failure.
    await options.autoLookup(db, musicDir, result.trackId).catch(() => {});
  }
  return result;
}
