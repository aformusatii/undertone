import { settingsPatchSchema } from '@app/shared';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import type { LibraryIndex } from '../../index/rescan.ts';
import { AppError } from '../../lib/errors.ts';
import { validate } from '../../lib/validation.ts';
import { createMetadataService, type MetadataServiceDeps } from '../../metadata/service.ts';
import {
  getSettingsRow,
  listProviderRows,
  toSettingsResponse,
  updateSettings,
} from './settings.repository.ts';

/**
 * Settings API. Secrets are write-only: the response always goes through
 * `toSettingsResponse`, which masks API keys and provider credentials. The
 * provider/AI test endpoints report a boolean + message, never the secret.
 */
export function createSettingsRoutes(
  db: Db,
  libraryIndex: LibraryIndex,
  metadataDeps: Pick<MetadataServiceDeps, 'fetchImpl' | 'musicBrainzBaseUrl'> = {},
): Hono {
  const app = new Hono();
  const service = createMetadataService({ db, ...metadataDeps });

  const currentSettings = () => toSettingsResponse(getSettingsRow(db), listProviderRows(db));

  app.get('/', (c) => c.json(currentSettings()));

  app.patch('/', validate('json', settingsPatchSchema), (c) => {
    updateSettings(db, c.req.valid('json'));
    return c.json(currentSettings());
  });

  app.post('/rescan', (c) => c.json(libraryIndex.trigger(), 202));

  app.get('/rescan/status', (c) => c.json(libraryIndex.status()));

  app.post('/providers/:providerId/test', async (c) => {
    const providerId = c.req.param('providerId');
    const result = await service.runProviderTest(providerId);
    if (!result) throw new AppError(404, 'NOT_FOUND', `Metadata provider ${providerId} is not available.`);
    return c.json(result);
  });

  app.post('/ai/test', async (c) => c.json(await service.runAiTest()));

  return app;
}
