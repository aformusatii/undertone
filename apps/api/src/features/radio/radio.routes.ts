import {
  checkStationRequestSchema,
  createStationRequestSchema,
  radioDirectoryQuerySchema,
  radioPreviewQuerySchema,
  reorderStationsRequestSchema,
  stationIdParamSchema,
  updateStationRequestSchema,
} from '@app/shared';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { AppError } from '../../lib/errors.ts';
import { validate } from '../../lib/validation.ts';
import { createNowPlayingCache } from '../../radio/icy.ts';
import { searchRadioBrowser } from '../../radio/radio-browser.ts';
import { relayStream } from '../../radio/relay.ts';
import { checkStreamUrl } from '../../radio/resolve-stream.ts';
import {
  createStation,
  deleteStation,
  getStation,
  listStations,
  RadioOrderError,
  RadioStationNotFoundError,
  reorderStations,
  updateStation,
} from './radio.repository.ts';

export type RadioRouteDeps = {
  fetchImpl?: typeof fetch | undefined;
  /** Radio Browser base URL; the public service by default. */
  radioBrowserBaseUrl?: string | undefined;
  /** How long to wait for the station to answer before 502 (tests shorten it). */
  relayConnectTimeoutMs?: number | undefined;
};

function asAppError(error: unknown): never {
  if (error instanceof RadioStationNotFoundError) {
    throw new AppError(404, 'NOT_FOUND', error.message);
  }
  if (error instanceof RadioOrderError) {
    throw new AppError(400, 'VALIDATION_ERROR', error.message);
  }
  throw error;
}

/**
 * Every radio endpoint in contracts/openapi.yaml. Stations never mix with the
 * music library: there is no route here that creates tracks or playlist
 * entries, and the relay is the only way a station reaches the audio element.
 */
export function createRadioRoutes(db: Db, deps: RadioRouteDeps = {}): Hono {
  const app = new Hono();
  const nowPlaying = createNowPlayingCache();

  app.get('/stations', (c) => c.json(listStations(db)));

  app.post('/stations', validate('json', createStationRequestSchema), async (c) => {
    const input = c.req.valid('json');

    // "Check and save": resolve a playlist when possible, but never refuse to
    // save because the stream is down (US8#3: warn and still save).
    let url = input.url;
    if (input.check) {
      const checked = await checkStreamUrl(input.url, deps.fetchImpl ?? fetch);
      if (checked.ok && checked.resolvedUrl !== null) url = checked.resolvedUrl;
    }

    const station = createStation(db, {
      name: input.name,
      url,
      note: input.note ?? null,
      directoryId: input.directoryId ?? null,
      country: input.country ?? null,
      genreTags: input.genreTags,
      codec: input.codec ?? null,
      bitrateKbps: input.bitrateKbps ?? null,
    });
    return c.json(station, 201);
  });

  app.patch('/stations/reorder', validate('json', reorderStationsRequestSchema), (c) => {
    const { stationIds } = c.req.valid('json');
    try {
      reorderStations(db, stationIds);
      return c.json({ ok: true });
    } catch (error) {
      asAppError(error);
    }
  });

  app.post('/stations/check', validate('json', checkStationRequestSchema), async (c) => {
    const { url } = c.req.valid('json');
    return c.json(await checkStreamUrl(url, deps.fetchImpl ?? fetch));
  });

  app.get('/stations/:stationId', validate('param', stationIdParamSchema), (c) => {
    const { stationId } = c.req.valid('param');
    try {
      return c.json(getStation(db, stationId));
    } catch (error) {
      asAppError(error);
    }
  });

  app.patch(
    '/stations/:stationId',
    validate('param', stationIdParamSchema),
    validate('json', updateStationRequestSchema),
    (c) => {
      const { stationId } = c.req.valid('param');
      const patch = c.req.valid('json');
      try {
        return c.json(updateStation(db, stationId, patch));
      } catch (error) {
        asAppError(error);
      }
    },
  );

  app.delete('/stations/:stationId', validate('param', stationIdParamSchema), (c) => {
    const { stationId } = c.req.valid('param');
    try {
      deleteStation(db, stationId);
      nowPlaying.clear(stationId);
      return c.body(null, 204);
    } catch (error) {
      asAppError(error);
    }
  });

  app.get('/stations/:stationId/stream', validate('param', stationIdParamSchema), async (c) => {
    const { stationId } = c.req.valid('param');
    let station: ReturnType<typeof getStation>;
    try {
      station = getStation(db, stationId);
    } catch (error) {
      asAppError(error);
    }
    return relayStream(
      c,
      { url: station.url, stationId: station.id },
      { nowPlaying, fetchImpl: deps.fetchImpl, connectTimeoutMs: deps.relayConnectTimeoutMs },
    );
  });

  app.get('/stations/:stationId/nowplaying', validate('param', stationIdParamSchema), (c) => {
    const { stationId } = c.req.valid('param');
    try {
      getStation(db, stationId);
    } catch (error) {
      asAppError(error);
    }
    const entry = nowPlaying.get(stationId);
    return c.json({ title: entry?.title ?? null, updatedAt: entry?.updatedAt ?? null });
  });

  app.get('/directory/search', validate('query', radioDirectoryQuerySchema), async (c) => {
    const query = c.req.valid('query');
    const data = await searchRadioBrowser(query, {
      baseUrl: deps.radioBrowserBaseUrl,
      fetchImpl: deps.fetchImpl,
    });
    return c.json({ data });
  });

  // A directory result can be heard before it is saved. It goes through the
  // same relay, so an HTTP/CORS-unfriendly preview still plays (US8#7).
  app.get('/preview/stream', validate('query', radioPreviewQuerySchema), async (c) => {
    const { url } = c.req.valid('query');
    return relayStream(
      c,
      { url, stationId: null },
      { nowPlaying, fetchImpl: deps.fetchImpl, connectTimeoutMs: deps.relayConnectTimeoutMs },
    );
  });

  return app;
}
