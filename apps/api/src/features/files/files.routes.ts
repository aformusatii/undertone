import {
  createFolderRequestSchema,
  deletePreviewRequestSchema,
  deleteRequestSchema,
  folderQuerySchema,
  moveRequestSchema,
  renameRequestSchema,
} from '@app/shared';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import type { AutoLookupHook } from '../../index/index-file.ts';
import { AppError } from '../../lib/errors.ts';
import { PathSafetyError } from '../../lib/path-safety.ts';
import { validate } from '../../lib/validation.ts';
import {
  ConflictError,
  createFolder,
  deleteItems,
  deletePreview,
  FolderNotFoundError,
  getFolderTree,
  ItemNotFoundError,
  listFolder,
  moveItems,
  renameItem,
} from './files.repository.ts';
import { receiveUpload, UploadRequestError, UploadTooLargeError } from './files.upload.ts';

/** Runs an operation with the folder watcher suppressed, when one is wired. */
export type SuppressWatcher = <T>(operation: () => Promise<T>) => Promise<T>;

function asAppError(error: unknown): never {
  if (error instanceof PathSafetyError) {
    throw new AppError(400, 'VALIDATION_ERROR', error.message);
  }
  if (error instanceof ConflictError) {
    throw new AppError(409, 'CONFLICT', error.message, {
      path: error.path,
      ...(error.destination === null ? {} : { destination: error.destination }),
    });
  }
  if (error instanceof FolderNotFoundError || error instanceof ItemNotFoundError) {
    throw new AppError(404, 'NOT_FOUND', error.message);
  }
  if (error instanceof UploadTooLargeError) {
    throw new AppError(413, 'PAYLOAD_TOO_LARGE', error.message);
  }
  if (error instanceof UploadRequestError) {
    throw new AppError(400, 'VALIDATION_ERROR', error.message);
  }
  throw error;
}

/**
 * `GET /api/files` and `GET /api/files/tree` (contracts/openapi.yaml) plus the
 * US3 mutations. Both read and write the real folder; every path goes through
 * lib/path-safety.ts first, and every mutation reconciles the index in place.
 */
export function createFilesRoutes(
  db: Db,
  musicDir: string,
  suppressWatcher?: SuppressWatcher,
  options: { maxUploadBytes?: number; autoLookup?: AutoLookupHook } = {},
): Hono {
  const app = new Hono();
  const run = suppressWatcher ?? (<T>(operation: () => Promise<T>) => operation());

  app.get('/', validate('query', folderQuerySchema), async (c) => {
    const { path } = c.req.valid('query');
    try {
      return c.json(await listFolder(db, musicDir, path));
    } catch (error) {
      asAppError(error);
    }
  });

  app.get('/tree', async (c) => c.json(await getFolderTree(musicDir)));

  app.post('/folders', validate('json', createFolderRequestSchema), async (c) => {
    const { path, name } = c.req.valid('json');
    try {
      const created = await run(() => createFolder(musicDir, path, name));
      return c.json(created, 201);
    } catch (error) {
      asAppError(error);
    }
  });

  app.post('/rename', validate('json', renameRequestSchema), async (c) => {
    const { path, newName, conflict } = c.req.valid('json');
    try {
      return c.json(await run(() => renameItem(db, musicDir, path, newName, conflict)));
    } catch (error) {
      asAppError(error);
    }
  });

  app.post('/move', validate('json', moveRequestSchema), async (c) => {
    const { items, destination, conflict } = c.req.valid('json');
    try {
      return c.json(await run(() => moveItems(db, musicDir, items, destination, conflict)));
    } catch (error) {
      asAppError(error);
    }
  });

  app.post('/delete-preview', validate('json', deletePreviewRequestSchema), async (c) => {
    const { paths } = c.req.valid('json');
    try {
      return c.json(await deletePreview(musicDir, paths));
    } catch (error) {
      asAppError(error);
    }
  });

  app.delete('/', validate('json', deleteRequestSchema), async (c) => {
    const { paths } = c.req.valid('json');
    try {
      return c.json(await run(() => deleteItems(db, musicDir, paths)));
    } catch (error) {
      asAppError(error);
    }
  });

  // Streaming multipart upload (US4). No JSON validator and no body limit: the
  // parser writes each part to disk as it arrives (see files.upload.ts).
  app.post('/upload', async (c) => {
    try {
      const result = await run(() =>
        receiveUpload({
          db,
          musicDir,
          request: c.req.raw,
          ...(options.maxUploadBytes === undefined ? {} : { maxBytes: options.maxUploadBytes }),
          ...(options.autoLookup === undefined ? {} : { autoLookup: options.autoLookup }),
        }),
      );
      return c.json(result);
    } catch (error) {
      asAppError(error);
    }
  });

  return app;
}
