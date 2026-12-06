import {
  addPlaylistEntriesQuerySchema,
  addPlaylistEntriesRequestSchema,
  createPlaylistFromFolderRequestSchema,
  createPlaylistRequestSchema,
  playlistIdParamSchema,
  removePlaylistEntriesRequestSchema,
  renamePlaylistRequestSchema,
  reorderPlaylistEntriesRequestSchema,
} from '@app/shared';
import { Hono } from 'hono';
import type { Db } from '../../db/client.ts';
import { AppError } from '../../lib/errors.ts';
import { PathSafetyError } from '../../lib/path-safety.ts';
import { validate } from '../../lib/validation.ts';
import {
  addPlaylistEntries,
  createPlaylist,
  createPlaylistFromFolder,
  deletePlaylist,
  duplicatePlaylist,
  getPlaylist,
  listPlaylists,
  PlaylistFolderNotFoundError,
  PlaylistNameConflictError,
  PlaylistNotFoundError,
  PlaylistOrderError,
  PlaylistTracksNotFoundError,
  removePlaylistEntries,
  removeUnavailableEntries,
  renamePlaylist,
  reorderPlaylistEntries,
} from './playlists.repository.ts';

function asAppError(error: unknown): never {
  if (error instanceof PathSafetyError) {
    throw new AppError(400, 'VALIDATION_ERROR', error.message);
  }
  if (error instanceof PlaylistNotFoundError || error instanceof PlaylistFolderNotFoundError) {
    throw new AppError(404, 'NOT_FOUND', error.message);
  }
  if (error instanceof PlaylistTracksNotFoundError) {
    throw new AppError(404, 'NOT_FOUND', error.message);
  }
  if (error instanceof PlaylistNameConflictError) {
    throw new AppError(409, 'CONFLICT', error.message);
  }
  if (error instanceof PlaylistOrderError) {
    throw new AppError(400, 'VALIDATION_ERROR', error.message);
  }
  throw error;
}

/**
 * Every playlist endpoint of contracts/openapi.yaml. Playlists only ever
 * reference tracks: no route here writes, renames or deletes a file (FR-060).
 */
export function createPlaylistRoutes(db: Db, musicDir: string): Hono {
  const app = new Hono();

  app.get('/', (c) => c.json(listPlaylists(db)));

  app.post('/', validate('json', createPlaylistRequestSchema), (c) => {
    const { name } = c.req.valid('json');
    try {
      return c.json(createPlaylist(db, name), 201);
    } catch (error) {
      asAppError(error);
    }
  });

  app.post('/from-folder', validate('json', createPlaylistFromFolderRequestSchema), async (c) => {
    const { folder, name } = c.req.valid('json');
    try {
      return c.json(await createPlaylistFromFolder(db, musicDir, folder, name), 201);
    } catch (error) {
      asAppError(error);
    }
  });

  app.get('/:playlistId', validate('param', playlistIdParamSchema), (c) => {
    const { playlistId } = c.req.valid('param');
    try {
      return c.json(getPlaylist(db, playlistId));
    } catch (error) {
      asAppError(error);
    }
  });

  app.patch(
    '/:playlistId',
    validate('param', playlistIdParamSchema),
    validate('json', renamePlaylistRequestSchema),
    (c) => {
      const { playlistId } = c.req.valid('param');
      const { name } = c.req.valid('json');
      try {
        return c.json(renamePlaylist(db, playlistId, name));
      } catch (error) {
        asAppError(error);
      }
    },
  );

  app.delete('/:playlistId', validate('param', playlistIdParamSchema), (c) => {
    const { playlistId } = c.req.valid('param');
    try {
      deletePlaylist(db, playlistId);
      return c.body(null, 204);
    } catch (error) {
      asAppError(error);
    }
  });

  app.post('/:playlistId/duplicate', validate('param', playlistIdParamSchema), (c) => {
    const { playlistId } = c.req.valid('param');
    try {
      return c.json(duplicatePlaylist(db, playlistId), 201);
    } catch (error) {
      asAppError(error);
    }
  });

  app.post(
    '/:playlistId/entries',
    validate('param', playlistIdParamSchema),
    validate('query', addPlaylistEntriesQuerySchema),
    validate('json', addPlaylistEntriesRequestSchema),
    (c) => {
      const { playlistId } = c.req.valid('param');
      const { duplicate } = c.req.valid('query');
      const { trackIds } = c.req.valid('json');
      try {
        return c.json(addPlaylistEntries(db, playlistId, trackIds, duplicate));
      } catch (error) {
        asAppError(error);
      }
    },
  );

  app.delete(
    '/:playlistId/entries',
    validate('param', playlistIdParamSchema),
    validate('json', removePlaylistEntriesRequestSchema),
    (c) => {
      const { playlistId } = c.req.valid('param');
      const { entryIds } = c.req.valid('json');
      try {
        return c.json(removePlaylistEntries(db, playlistId, entryIds));
      } catch (error) {
        asAppError(error);
      }
    },
  );

  app.patch(
    '/:playlistId/entries/reorder',
    validate('param', playlistIdParamSchema),
    validate('json', reorderPlaylistEntriesRequestSchema),
    (c) => {
      const { playlistId } = c.req.valid('param');
      const { entryIds } = c.req.valid('json');
      try {
        return c.json(reorderPlaylistEntries(db, playlistId, entryIds));
      } catch (error) {
        asAppError(error);
      }
    },
  );

  app.post('/:playlistId/remove-unavailable', validate('param', playlistIdParamSchema), (c) => {
    const { playlistId } = c.req.valid('param');
    try {
      return c.json(removeUnavailableEntries(db, playlistId));
    } catch (error) {
      asAppError(error);
    }
  });

  return app;
}
