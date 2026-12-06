import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { trackIdParamSchema } from '@app/shared';
import { eq } from 'drizzle-orm';
import { Hono } from 'hono';
import type { Db } from '../db/client.ts';
import { tracks } from '../db/schema.ts';
import { AUDIO_MIME_TYPES, type AudioExtension, audioExtensionOf } from '../index/tag-reader.ts';
import { AppError } from '../lib/errors.ts';
import { PathSafetyError, resolveAndCheck } from '../lib/path-safety.ts';
import { validate } from '../lib/validation.ts';
import { contentRangeHeader, parseRangeHeader, unsatisfiedContentRangeHeader } from './range.ts';

/**
 * `GET /api/stream/:trackId` — the only way audio reaches the browser. Supports
 * HTTP range requests so `<audio>` can seek (FR-040). The file is resolved and
 * confined to MUSIC_DIR first; nothing outside it can ever be streamed.
 */
export function createStreamRoutes(db: Db, musicDir: string): Hono {
  const app = new Hono();

  app.get('/:trackId', validate('param', trackIdParamSchema), async (c) => {
    const { trackId } = c.req.valid('param');
    const track = db.select().from(tracks).where(eq(tracks.id, trackId)).get();
    if (!track) throw new AppError(404, 'NOT_FOUND', 'That track was not found.');

    let absolute: string;
    try {
      absolute = resolveAndCheck(musicDir, track.path);
    } catch (error) {
      if (error instanceof PathSafetyError) {
        throw new AppError(400, 'VALIDATION_ERROR', error.message);
      }
      throw error;
    }

    let size: number;
    try {
      const stats = await stat(absolute);
      if (!stats.isFile()) throw new Error('not a file');
      size = stats.size;
    } catch {
      throw new AppError(404, 'NOT_FOUND', 'The audio file is no longer on disk. Rescan the library.');
    }

    const extension = (audioExtensionOf(track.name) ?? (track.format as AudioExtension)) as AudioExtension;
    const contentType = AUDIO_MIME_TYPES[extension] ?? 'application/octet-stream';
    const parsed = parseRangeHeader(c.req.header('Range'), size);

    if (parsed.kind === 'unsatisfiable') {
      return c.body(null, 416, {
        'Accept-Ranges': 'bytes',
        'Content-Range': unsatisfiedContentRangeHeader(size),
        'Content-Type': contentType,
      });
    }

    if (parsed.kind === 'full') {
      const stream = createReadStream(absolute);
      c.header('Accept-Ranges', 'bytes');
      c.header('Content-Type', contentType);
      c.header('Content-Length', String(size));
      c.header('Cache-Control', 'private, max-age=0, must-revalidate');
      return c.body(Readable.toWeb(stream) as unknown as ReadableStream, 200);
    }

    const { start, end } = parsed.range;
    const stream = createReadStream(absolute, { start, end });
    c.header('Accept-Ranges', 'bytes');
    c.header('Content-Type', contentType);
    c.header('Content-Length', String(end - start + 1));
    c.header('Content-Range', contentRangeHeader(parsed.range, size));
    c.header('Cache-Control', 'private, max-age=0, must-revalidate');
    return c.body(Readable.toWeb(stream) as unknown as ReadableStream, 206);
  });

  return app;
}
