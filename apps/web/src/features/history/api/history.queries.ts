import type { ClearHistoryRequest, Paginated, PlayEvent } from '@app/shared';
import { queryOptions } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client.ts';

export type HistoryFilters = {
  q?: string | undefined;
  device?: string | undefined;
  from?: string | undefined;
  to?: string | undefined;
  page?: number | undefined;
};

function historyParams(filters: HistoryFilters): string {
  const params = new URLSearchParams();
  if (filters.q !== undefined && filters.q !== '') params.set('q', filters.q);
  if (filters.device !== undefined && filters.device !== '') params.set('device', filters.device);
  if (filters.from !== undefined && filters.from !== '') params.set('from', filters.from);
  if (filters.to !== undefined && filters.to !== '') params.set('to', filters.to);
  params.set('page', String(filters.page ?? 1));
  params.set('pageSize', '50');
  return params.toString();
}

/** Newest-first history, newest page first; the API groups by day at read time. */
export function historyQueryOptions(filters: HistoryFilters) {
  return queryOptions({
    queryKey: ['history', filters],
    queryFn: () => apiRequest<Paginated<PlayEvent>>(`/api/history?${historyParams(filters)}`),
  });
}

/** Clears all history or one date range (FR-093). */
export function clearHistoryRequest(range: ClearHistoryRequest = {}): Promise<void> {
  return apiRequest<void>('/api/history', {
    method: 'DELETE',
    body: JSON.stringify(range),
  });
}
