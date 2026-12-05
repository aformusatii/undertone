import { folderQuerySchema } from '@app/shared';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { AppError } from '../../lib/errors.ts';
import { PathSafetyError } from '../../lib/path-safety.ts';
import { validate } from '../../lib/validation.ts';
import { FolderNotFoundError, getFolderTree, listFolder } from './files.repository.ts';

/**
 * `GET /api/files` and `GET /api/files/tree` (contracts/openapi.yaml). Both read
 * the real folder; every path goes through lib/path-safety.ts first.
 */
export function createFilesRoutes(db: Db, musicDir: string): Hono {
  const app = new Hono();

  app.get('/', validate('query', folderQuerySchema), async (c) => {
    const { path } = c.req.valid('query');
    try {
      return c.json(await listFolder(db, musicDir, path));
    } catch (error) {
      if (error instanceof PathSafetyError) {
        throw new AppError(400, 'VALIDATION_ERROR', error.message);
      }
      if (error instanceof FolderNotFoundError) {
        throw new AppError(404, 'NOT_FOUND', error.message);
      }
      throw error;
    }
  });

  app.get('/tree', async (c) => c.json(await getFolderTree(musicDir)));

  return app;
}
