import type {
  AiProposal,
  BulkLookupResult,
  LookupProposal,
  MetadataField,
  MetadataPatch,
  Track,
  TrackProperties,
} from '@app/shared';
import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import { apiRequest } from '@/lib/api-client.ts';

/** Metadata API (US7, contracts/openapi.yaml). Proposals are never persisted. */

export const trackPropertiesQueryOptions = (trackId: number) =>
  queryOptions({
    queryKey: ['tracks', 'properties', trackId],
    queryFn: () => apiRequest<TrackProperties>(`/api/tracks/${trackId}`),
  });

export function fetchTrackProperties(trackId: number): Promise<TrackProperties> {
  return apiRequest<TrackProperties>(`/api/tracks/${trackId}`);
}

export function saveMetadataRequest(trackId: number, fields: MetadataPatch): Promise<Track> {
  return apiRequest<Track>(`/api/tracks/${trackId}`, {
    method: 'PATCH',
    body: JSON.stringify({ fields }),
  });
}

export function saveBulkMetadataRequest(trackIds: number[], fields: MetadataPatch): Promise<unknown> {
  return apiRequest('/api/tracks', {
    method: 'PATCH',
    body: JSON.stringify({ trackIds, fields }),
  });
}

export function lookupRequest(trackId: number): Promise<LookupProposal> {
  return apiRequest<LookupProposal>(`/api/tracks/${trackId}/lookup`, { method: 'POST' });
}

export function bulkLookupRequest(trackIds: number[]): Promise<BulkLookupResult[]> {
  return apiRequest<BulkLookupResult[]>('/api/tracks/bulk/lookup', {
    method: 'POST',
    body: JSON.stringify({ trackIds }),
  });
}

export function acceptProposalRequest(trackId: number, fields: MetadataField[]): Promise<unknown> {
  return apiRequest(`/api/tracks/${trackId}/lookup/accept`, {
    method: 'POST',
    body: JSON.stringify({ fields }),
  });
}

export function askAiRequest(trackId: number, hint: string): Promise<AiProposal> {
  return apiRequest<AiProposal>(`/api/tracks/${trackId}/ai`, {
    method: 'POST',
    body: JSON.stringify(hint.trim() === '' ? {} : { hint: hint.trim() }),
  });
}

/** Refreshes every list that displays effective metadata. */
export function useInvalidateMetadata() {
  const queryClient = useQueryClient();
  return async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ['tracks'] }),
      queryClient.invalidateQueries({ queryKey: ['files'] }),
      queryClient.invalidateQueries({ queryKey: ['playlists'] }),
      queryClient.invalidateQueries({ queryKey: ['queue'] }),
    ]);
  };
}

export function useSaveMetadata() {
  const invalidate = useInvalidateMetadata();
  return useMutation({
    mutationFn: ({ trackId, fields }: { trackId: number; fields: MetadataPatch }) =>
      saveMetadataRequest(trackId, fields),
    onSuccess: invalidate,
  });
}

export function useSaveBulkMetadata() {
  const invalidate = useInvalidateMetadata();
  return useMutation({
    mutationFn: ({ trackIds, fields }: { trackIds: number[]; fields: MetadataPatch }) =>
      saveBulkMetadataRequest(trackIds, fields),
    onSuccess: invalidate,
  });
}
