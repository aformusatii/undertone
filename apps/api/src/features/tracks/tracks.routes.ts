import { searchQuerySchema, trackListQuerySchema } from '@app/shared';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { validate } from '../../lib/validation.ts';
import { listTracks, searchTracks } from './tracks.repository.ts';

/**
 * `GET /api/tracks` — the library table (FR-050/051/053) — and
 * `GET /api/search` — global as-you-type search (FR-052). Both answer with the
 * effective display values, so the client never re-implements precedence.
 * Metadata editing endpoints for these tracks arrive with US7.
 */
export function createTracksRoutes(db: Db): Hono {
  return new Hono().get('/', validate('query', trackListQuerySchema), (c) =>
    c.json(listTracks(db, c.req.valid('query'))),
  );
}

export function createSearchRoutes(db: Db): Hono {
  return new Hono().get('/', validate('query', searchQuerySchema), (c) =>
    c.json(searchTracks(db, c.req.valid('query'))),
  );
}
