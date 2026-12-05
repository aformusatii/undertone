import { clearHistoryRequestSchema, historyListQuerySchema, playEventCreateSchema } from '@app/shared';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { AppError, validationError } from '../../lib/errors.ts';
import { issuesToFields, validate } from '../../lib/validation.ts';
import { clearHistory, HistoryTargetNotFoundError, listHistory, recordPlay } from './history.repository.ts';

/**
 * Playback history API (US9, contracts/openapi.yaml). The client enforces the
 * play threshold; this server stores the event transactionally with the
 * library columns and refuses to record while History recording is off.
 */
export function createHistoryRoutes(db: Db): Hono {
  const app = new Hono();

  app.get('/', validate('query', historyListQuerySchema), (c) =>
    c.json(listHistory(db, c.req.valid('query'))),
  );

  app.post('/', validate('json', playEventCreateSchema), (c) => {
    try {
      const event = recordPlay(db, c.req.valid('json'));
      // Recording is off: silently skipped, indistinguishable from success.
      if (event === null) return c.body(null, 204);
      return c.json(event, 201);
    } catch (error) {
      if (error instanceof HistoryTargetNotFoundError) {
        throw new AppError(404, 'NOT_FOUND', error.message);
      }
      throw error;
    }
  });

  app.delete('/', async (c) => {
    // The body is optional: an empty DELETE means "clear everything".
    const body: unknown = await c.req.json().catch(() => ({}));
    const parsed = clearHistoryRequestSchema.safeParse(body);
    if (!parsed.success) throw validationError(issuesToFields(parsed.error.issues));
    clearHistory(db, parsed.data);
    return c.body(null, 204);
  });

  return app;
}
