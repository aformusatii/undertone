import type { DuplicateStrategy, Playlist, PlaylistSummary } from '@app/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client.ts';

/**
 * Playlist API (US6, contracts/openapi.yaml). Counts and durations are derived
 * server-side; the client never sums tracks itself so a playlist's header and
 * sidebar always agree. Lists refresh on a short interval so an external file
 * change (marking an entry Unavailable) shows up without a reload.
 */

export const playlistsQueryOptions = queryOptions({
  queryKey: ['playlists'],
  queryFn: () => apiRequest<PlaylistSummary[]>('/api/playlists'),
  refetchInterval: 15_000,
});

export const playlistQueryOptions = (playlistId: number) =>
  queryOptions({
    queryKey: ['playlists', playlistId],
    queryFn: () => apiRequest<Playlist>(`/api/playlists/${playlistId}`),
    refetchInterval: 5_000,
  });

export function fetchPlaylist(playlistId: number): Promise<Playlist> {
  return apiRequest<Playlist>(`/api/playlists/${playlistId}`);
}

export function createPlaylistRequest(name: string): Promise<Playlist> {
  return apiRequest<Playlist>('/api/playlists', { method: 'POST', body: JSON.stringify({ name }) });
}

export function createPlaylistFromFolderRequest(folder: string, name?: string): Promise<Playlist> {
  return apiRequest<Playlist>('/api/playlists/from-folder', {
    method: 'POST',
    body: JSON.stringify(name === undefined ? { folder } : { folder, name }),
  });
}

export function renamePlaylistRequest(playlistId: number, name: string): Promise<Playlist> {
  return apiRequest<Playlist>(`/api/playlists/${playlistId}`, {
    method: 'PATCH',
    body: JSON.stringify({ name }),
  });
}

export function duplicatePlaylistRequest(playlistId: number): Promise<Playlist> {
  return apiRequest<Playlist>(`/api/playlists/${playlistId}/duplicate`, { method: 'POST' });
}

export function deletePlaylistRequest(playlistId: number): Promise<void> {
  return apiRequest<void>(`/api/playlists/${playlistId}`, { method: 'DELETE' });
}

export function addPlaylistEntriesRequest(
  playlistId: number,
  trackIds: number[],
  duplicate: DuplicateStrategy = 'add',
): Promise<Playlist> {
  return apiRequest<Playlist>(`/api/playlists/${playlistId}/entries?duplicate=${duplicate}`, {
    method: 'POST',
    body: JSON.stringify({ trackIds }),
  });
}

export function removePlaylistEntriesRequest(playlistId: number, entryIds: number[]): Promise<Playlist> {
  return apiRequest<Playlist>(`/api/playlists/${playlistId}/entries`, {
    method: 'DELETE',
    body: JSON.stringify({ entryIds }),
  });
}

export function reorderPlaylistEntriesRequest(playlistId: number, entryIds: number[]): Promise<Playlist> {
  return apiRequest<Playlist>(`/api/playlists/${playlistId}/entries/reorder`, {
    method: 'PATCH',
    body: JSON.stringify({ entryIds }),
  });
}

export function removeUnavailableEntriesRequest(playlistId: number): Promise<Playlist> {
  return apiRequest<Playlist>(`/api/playlists/${playlistId}/remove-unavailable`, { method: 'POST' });
}
