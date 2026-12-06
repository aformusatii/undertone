import type { LibraryStats, RescanStatus, Settings, SettingsPatch } from '@app/shared';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client.ts';

export const settingsQueryOptions = queryOptions({
  queryKey: ['settings'],
  queryFn: () => apiRequest<Settings>('/api/settings'),
});

export const libraryStatsQueryOptions = queryOptions({
  queryKey: ['library', 'stats'],
  queryFn: () => apiRequest<LibraryStats>('/api/library/stats'),
});

export const rescanStatusQueryOptions = queryOptions({
  queryKey: ['library', 'rescan', 'status'],
  queryFn: () => apiRequest<RescanStatus>('/api/settings/rescan/status'),
  // Poll only while a scan is running; idle costs nothing extra.
  refetchInterval: (query) => (query.state.data?.running ? 1_000 : false),
});

export function useRescanLibrary() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => apiRequest<RescanStatus>('/api/settings/rescan', { method: 'POST' }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['library'] }),
        queryClient.invalidateQueries({ queryKey: ['files'] }),
      ]);
    },
  });
}

export type ConnectionTest = { ok: boolean; message: string | null };

/** Tests one metadata provider (US7, T109). Credentials never leave the server. */
export function testProviderRequest(providerId: string): Promise<ConnectionTest> {
  return apiRequest<ConnectionTest>(`/api/settings/providers/${encodeURIComponent(providerId)}/test`, {
    method: 'POST',
  });
}

/** Tests the OpenAI-compatible AI service with the saved settings. */
export function testAiRequest(): Promise<ConnectionTest> {
  return apiRequest<ConnectionTest>('/api/settings/ai/test', { method: 'POST' });
}

export function updateSettingsRequest(patch: SettingsPatch): Promise<Settings> {
  return apiRequest<Settings>('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}
