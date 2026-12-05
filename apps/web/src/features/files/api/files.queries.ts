import type { FolderList, FolderTree } from '@app/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client.ts';

/** Folder listings and the sidebar tree (US1). Paths stay relative to MUSIC_DIR. */
export const folderQueryOptions = (path: string) =>
  queryOptions({
    queryKey: ['files', 'folder', path],
    queryFn: () => apiRequest<FolderList>(`/api/files?path=${encodeURIComponent(path)}`),
  });

export const folderTreeQueryOptions = queryOptions({
  queryKey: ['files', 'tree'],
  queryFn: () => apiRequest<FolderTree>('/api/files/tree'),
  // The watcher invalidates this after external changes; a short stale time
  // keeps navigation from re-walking the whole tree on every screen.
  staleTime: 30_000,
});
