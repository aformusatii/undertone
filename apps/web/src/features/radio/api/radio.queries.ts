import type {
  CheckStationResult,
  CreateStationRequest,
  NowPlaying,
  RadioDirectoryEntry,
  RadioStation,
  UpdateStationRequest,
} from '@app/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client.ts';

/**
 * Radio API (US8, contracts/openapi.yaml). Stations are their own resource:
 * nothing here ever returns or touches a Track.
 */

export const radioStationsQueryOptions = queryOptions({
  queryKey: ['radio', 'stations'],
  queryFn: () => apiRequest<RadioStation[]>('/api/radio/stations'),
  refetchInterval: 30_000,
});

export type DirectoryFilters = {
  q?: string;
  tag?: string;
  country?: string;
  language?: string;
};

function directoryQuery(filters: DirectoryFilters): string {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set('q', filters.q.trim());
  if (filters.tag?.trim()) params.set('tag', filters.tag.trim());
  if (filters.country?.trim()) params.set('country', filters.country.trim());
  if (filters.language?.trim()) params.set('language', filters.language.trim());
  params.set('limit', '50');
  return params.toString();
}

export function searchDirectoryRequest(filters: DirectoryFilters): Promise<RadioDirectoryEntry[]> {
  return apiRequest<{ data: RadioDirectoryEntry[] }>(
    `/api/radio/directory/search?${directoryQuery(filters)}`,
  ).then((body) => body.data);
}

export const directorySearchQueryOptions = (filters: DirectoryFilters) =>
  queryOptions({
    queryKey: ['radio', 'directory', filters],
    queryFn: () => searchDirectoryRequest(filters),
    enabled: Object.values(filters).some((value) => (value ?? '').trim() !== ''),
    staleTime: 30_000,
  });

export function checkStreamRequest(url: string): Promise<CheckStationResult> {
  return apiRequest<CheckStationResult>('/api/radio/stations/check', {
    method: 'POST',
    body: JSON.stringify({ url }),
  });
}

export function createStationRequest(input: CreateStationRequest): Promise<RadioStation> {
  return apiRequest<RadioStation>('/api/radio/stations', {
    method: 'POST',
    body: JSON.stringify(input),
  });
}

export function updateStationRequest(stationId: number, patch: UpdateStationRequest): Promise<RadioStation> {
  return apiRequest<RadioStation>(`/api/radio/stations/${stationId}`, {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}

export function deleteStationRequest(stationId: number): Promise<void> {
  return apiRequest<void>(`/api/radio/stations/${stationId}`, { method: 'DELETE' });
}

export function reorderStationsRequest(stationIds: number[]): Promise<void> {
  return apiRequest<void>('/api/radio/stations/reorder', {
    method: 'PATCH',
    body: JSON.stringify({ stationIds }),
  });
}

export function nowPlayingRequest(stationId: number): Promise<NowPlaying> {
  return apiRequest<NowPlaying>(`/api/radio/stations/${stationId}/nowplaying`);
}
