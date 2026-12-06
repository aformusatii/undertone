import type { Track } from '@app/shared';
import type { QueryClient } from '@tanstack/react-query';
import { folderQueryOptions } from '@/features/files/api/files.queries.ts';

/**
 * Recursive folder expansion for "Add to playlist" (US6 acceptance 3): every
 * audio file in the folder and its sub-folders, in the folder view's order
 * (this folder's files first, then each sub-folder in name order). The folder
 * listings are ordinary queries, so the files are also indexed on demand.
 */
export async function tracksUnderFolders(queryClient: QueryClient, folders: string[]): Promise<Track[]> {
  const seen = new Set<number>();
  const tracks: Track[] = [];

  async function walk(folder: string): Promise<void> {
    const list = await queryClient.fetchQuery(folderQueryOptions(folder));
    for (const track of list.files) {
      if (seen.has(track.id)) continue;
      seen.add(track.id);
      tracks.push(track);
    }
    for (const child of list.folders) await walk(child.path);
  }

  for (const folder of folders) await walk(folder);
  return tracks;
}
