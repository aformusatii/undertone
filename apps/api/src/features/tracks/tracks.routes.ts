import {
  acceptProposalRequestSchema,
  aiLookupRequestSchema,
  bulkLookupRequestSchema,
  bulkMetadataPatchSchema,
  type MetadataField,
  metadataPatchSchema,
  searchQuerySchema,
  trackListQuerySchema,
} from '@app/shared';
import { Hono } from 'hono';
import { z } from 'zod';
import type { Db } from '../../db/client.ts';
import { AppError, validationError } from '../../lib/errors.ts';
import { validate } from '../../lib/validation.ts';
import { ProviderError } from '../../metadata/provider.ts';
import { AiNotConfiguredError, createMetadataService, NoProposalError } from '../../metadata/service.ts';
import {
  applyMetadataPatch,
  getTrackProperties,
  getTrackRow,
  resolvedTrack,
} from './track-fields.repository.ts';
import { listTracks, searchTracks } from './tracks.repository.ts';

/**
 * Library, search and metadata API (US5 + US7, contracts/openapi.yaml).
 * Metadata edits live in the app's database; no request here ever writes to an
 * audio file or its tags (FR-070).
 */

const singlePatchSchema = z.object({ fields: metadataPatchSchema });

export type TracksRoutesOptions = {
  fetchImpl?: typeof fetch;
  musicBrainzBaseUrl?: string;
  now?: () => Date;
};

function trackIdParam(value: string): number {
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) {
    throw new AppError(404, 'NOT_FOUND', 'Track not found.');
  }
  return id;
}

function requireTrack(db: Db, id: number) {
  const row = getTrackRow(db, id);
  if (!row) throw new AppError(404, 'NOT_FOUND', `Track ${id} was not found.`);
  return row;
}

function metadataError(error: unknown): never {
  if (error instanceof ProviderError) {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', error.message);
  }
  if (error instanceof AiNotConfiguredError) {
    throw new AppError(409, 'CONFLICT', error.message);
  }
  if (error instanceof NoProposalError) {
    throw new AppError(409, 'CONFLICT', error.message);
  }
  throw error;
}

export function createTracksRoutes(db: Db, options: TracksRoutesOptions = {}): Hono {
  const service = createMetadataService({ db, ...options });
  const app = new Hono();

  app.get('/', validate('query', trackListQuerySchema), (c) => c.json(listTracks(db, c.req.valid('query'))));

  app.patch('/', validate('json', bulkMetadataPatchSchema), (c) => {
    const { trackIds, fields } = c.req.valid('json');
    for (const id of trackIds) requireTrack(db, id);
    applyMetadataPatch(db, trackIds, fields);
    return c.json({ updated: trackIds.length });
  });

  app.post('/bulk/lookup', validate('json', bulkLookupRequestSchema), async (c) => {
    const { trackIds } = c.req.valid('json');
    const results = [];
    for (const trackId of trackIds) {
      if (!getTrackRow(db, trackId)) {
        results.push({ trackId, proposal: null, error: `Track ${trackId} was not found.` });
        continue;
      }
      try {
        results.push({ trackId, proposal: await service.lookupTrack(trackId), error: null });
      } catch (error) {
        results.push({
          trackId,
          proposal: null,
          error: error instanceof Error ? error.message : 'The metadata lookup failed.',
        });
      }
    }
    return c.json(results);
  });

  app.get('/:id', (c) => {
    const id = trackIdParam(c.req.param('id'));
    const properties = getTrackProperties(db, id);
    if (!properties) throw new AppError(404, 'NOT_FOUND', `Track ${id} was not found.`);
    return c.json(properties);
  });

  app.patch('/:id', validate('json', singlePatchSchema), (c) => {
    const id = trackIdParam(c.req.param('id'));
    requireTrack(db, id);
    applyMetadataPatch(db, [id], c.req.valid('json').fields);
    return c.json(resolvedTrack(db, id));
  });

  app.post('/:id/lookup', async (c) => {
    const id = trackIdParam(c.req.param('id'));
    requireTrack(db, id);
    try {
      return c.json(await service.lookupTrack(id));
    } catch (error) {
      metadataError(error);
    }
  });

  app.post('/:id/lookup/accept', validate('json', acceptProposalRequestSchema), (c) => {
    const id = trackIdParam(c.req.param('id'));
    requireTrack(db, id);
    const fields = c.req.valid('json').fields as MetadataField[];
    try {
      service.accept(id, fields);
    } catch (error) {
      metadataError(error);
    }
    return c.json({ accepted: fields });
  });

  app.post('/:id/ai', async (c) => {
    const id = trackIdParam(c.req.param('id'));
    requireTrack(db, id);
    const body = await c.req.json().catch(() => ({}));
    const parsed = aiLookupRequestSchema.safeParse(body ?? {});
    if (!parsed.success) throw validationError({ hint: 'The hint must be at most 500 characters.' });
    try {
      return c.json(await service.askAi(id, parsed.data.hint));
    } catch (error) {
      metadataError(error);
    }
  });

  return app;
}

export function createSearchRoutes(db: Db): Hono {
  return new Hono().get('/', validate('query', searchQuerySchema), (c) =>
    c.json(searchTracks(db, c.req.valid('query'))),
  );
}
