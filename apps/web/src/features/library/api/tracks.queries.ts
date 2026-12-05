import type { Paginated, SearchResult, Track, TrackListQuery } from '@app/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client.ts';

/** The library table is server-sorted and server-paged (FR-050, US5). */
export const tracksListQueryOptions = (query: TrackListQuery) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== '') params.set(key, String(value));
  }
  return queryOptions({
    queryKey: ['tracks', 'list', params.toString()],
    queryFn: () => apiRequest<Paginated<Track>>(`/api/tracks?${params.toString()}`),
  });
};

/** Global as-you-type search, available from every screen (FR-052). */
export const searchQueryOptions = (q: string) =>
  queryOptions({
    queryKey: ['tracks', 'search', q],
    queryFn: () => apiRequest<SearchResult>(`/api/search?q=${encodeURIComponent(q)}`),
    enabled: q.length > 0,
    staleTime: 10_000,
  });
