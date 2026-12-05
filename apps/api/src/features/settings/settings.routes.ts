import { settingsPatchSchema } from '@app/shared';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import type { LibraryIndex } from '../../index/rescan.ts';
import { validate } from '../../lib/validation.ts';
import {
  getSettingsRow,
  listProviderRows,
  toSettingsResponse,
  updateSettings,
} from './settings.repository.ts';

/**
 * Settings API. Secrets are write-only: the response always goes through
 * `toSettingsResponse`, which masks API keys and provider credentials.
 */
export function createSettingsRoutes(db: Db, libraryIndex: LibraryIndex): Hono {
  const app = new Hono();

  const currentSettings = () => toSettingsResponse(getSettingsRow(db), listProviderRows(db));

  app.get('/', (c) => c.json(currentSettings()));

  app.patch('/', validate('json', settingsPatchSchema), (c) => {
    updateSettings(db, c.req.valid('json'));
    return c.json(currentSettings());
  });

  app.post('/rescan', (c) => c.json(libraryIndex.trigger(), 202));

  app.get('/rescan/status', (c) => c.json(libraryIndex.status()));

  return app;
}
