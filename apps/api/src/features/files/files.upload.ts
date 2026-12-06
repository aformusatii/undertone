import { randomUUID } from 'node:crypto';
import { createWriteStream, existsSync } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { BulkItem, BulkResult, ConflictStrategy } from '@app/shared';
import { conflictStrategySchema } from '@app/shared';
import Busboy from 'busboy';
import type { Db } from '../../db/client.ts';
import { type AutoLookupHook, indexUploadedFile } from '../../index/index-file.ts';
import { reconcileDeleted } from '../../index/reconcile-operation.ts';
import { isSupportedAudioFile } from '../../index/tag-reader.ts';
import { assertSafeName, isSafeRelativePath, resolveAndCheck } from '../../lib/path-safety.ts';
import { ConflictError, ItemNotFoundError, uniqueName } from './files.repository.ts';

/**
 * Streaming upload (US4, FR-030–033). A dropped file is never buffered in
 * memory: busboy hands us the bytes as they arrive, they go to a hidden temp
 * file in the music root (same filesystem, so the final move is atomic), and
 * the shared indexer reads the tags immediately on completion. A partial file
 * is always removed — on a size limit, a disk error or a client disconnect.
 *
 * `POST /api/files/upload` is multipart/form-data:
 *   destination  target folder relative to MUSIC_DIR ("" = root)
 *   paths        JSON array of each file's path relative to `destination`
 *                (this is how a dropped folder keeps its structure)
 *   conflict     replace | keepBoth | skip, applied to every conflict
 *   files        the file parts, in the same order as `paths`
 */

/** FR-032: long DJ mixes (hundreds of MB) must work; the ceiling is 4 GiB. */
export const DEFAULT_MAX_UPLOAD_BYTES = 4 * 1024 ** 3;

/** The body is not multipart or a form field is malformed. */
export class UploadRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UploadRequestError';
  }
}

/** The request body exceeded the configured upload ceiling. */
export class UploadTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`Uploads are limited to ${Math.round(maxBytes / 1024 ** 3)} GiB per file.`);
    this.name = 'UploadTooLargeError';
  }
}

type ReceivedFile = {
  /** Original filename, used as the display name and the path fallback. */
  name: string;
  tempPath: string | null;
  /** True when the part was discarded because a 409 is already pending. */
  discarded: boolean;
};

type FieldValues = {
  destination?: string;
  paths?: string;
  conflict?: string;
};

function parsePaths(raw: string | undefined): string[] {
  if (raw === undefined || raw.trim() === '') return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new UploadRequestError('The "paths" field must be a JSON array of relative paths.');
  }
  if (!Array.isArray(parsed) || parsed.some((value) => typeof value !== 'string')) {
    throw new UploadRequestError('The "paths" field must be a JSON array of relative paths.');
  }
  return parsed as string[];
}

/** A file path inside the destination: no traversal, no absolute paths, no NUL. */
function uploadRelativePath(raw: string): string {
  const value = raw.trim().replace(/^\.\/+/, '');
  if (!isSafeRelativePath(value) || value === '') {
    throw new UploadRequestError(`"${raw}" is not a safe path inside the music folder.`);
  }
  return value;
}

/** The destination folder: "" (the music root) is valid, files are not. */
function destinationPath(raw: string): string {
  const value = raw.trim().replace(/^\.\/+/, '');
  if (!isSafeRelativePath(value)) {
    throw new UploadRequestError(`"${raw}" is not a safe folder inside the music folder.`);
  }
  return value;
}

function joinRelative(base: string, relative: string): string {
  return base === '' ? relative : `${base}/${relative}`;
}

function push(
  items: BulkItem[],
  relativePath: string,
  status: BulkItem['status'],
  reason: string | null = null,
): void {
  items.push({ path: relativePath, status, reason });
}

/**
 * Receives one multipart request and returns a per-file result. Files are
 * applied in order; one failure never stops the rest (FR-025/FR-032).
 */
export async function receiveUpload(options: {
  db: Db;
  musicDir: string;
  request: Request;
  maxBytes?: number;
  /** Automatic metadata lookup after a new track is indexed (US7, FR-074). */
  autoLookup?: AutoLookupHook;
}): Promise<BulkResult> {
  const { db, musicDir, request } = options;
  const maxBytes = options.maxBytes ?? DEFAULT_MAX_UPLOAD_BYTES;

  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.toLowerCase().startsWith('multipart/form-data')) {
    throw new UploadRequestError('Uploads must be sent as multipart/form-data.');
  }
  if (!request.body) throw new UploadRequestError('The upload body is empty.');

  const fields: FieldValues = {};
  const received: ReceivedFile[] = [];
  const writes: Promise<void>[] = [];
  const tempPaths = new Set<string>();
  let tooLarge = false;
  let requestError: Error | null = null;

  let busboy: ReturnType<typeof Busboy>;
  try {
    busboy = Busboy({
      headers: Object.fromEntries(request.headers.entries()),
      limits: {
        fileSize: maxBytes,
        files: 1_000,
        fields: 10,
        // Paths are short; a huge field is a bug or an attack.
        fieldSize: 1024 * 1024,
      },
    });
  } catch {
    throw new UploadRequestError('The multipart request is malformed (missing or invalid boundary).');
  }

  busboy.on('field', (name, value) => {
    if (name === 'destination' || name === 'paths' || name === 'conflict') {
      fields[name] = value;
    }
  });

  busboy.on('file', (name, stream, info) => {
    if (name !== 'files') {
      stream.resume();
      return;
    }

    const displayName = path.posix.basename(info.filename ?? 'upload');
    const entry: ReceivedFile = { name: displayName, tempPath: null, discarded: false };
    received.push(entry);

    // A conflict without a strategy stops the request with 409 before the file
    // is written. Our client sends the fields first, so this is the normal path;
    // a late conflict is caught again when the file is applied.
    if (fields.conflict === undefined && fields.paths !== undefined && requestError === null) {
      try {
        const paths = parsePaths(fields.paths);
        const relative = uploadRelativePath(paths[received.length - 1] ?? displayName);
        const destination = destinationPath(fields.destination ?? '');
        const target = joinRelative(destination, relative);
        if (existsSync(resolveAndCheck(musicDir, target))) {
          entry.discarded = true;
          requestError = new ConflictError(
            `"${path.posix.basename(target)}" already exists in ${
              destination === '' ? 'the music folder' : `"${destination}"`
            }.`,
            relative,
            destination,
          );
        }
      } catch (error) {
        requestError = error instanceof Error ? error : new Error('Invalid upload path.');
      }
    }

    if (entry.discarded) {
      stream.resume();
      return;
    }

    const tempName = `.undertone-upload-${randomUUID()}.part`;
    const tempPath = resolveAndCheck(musicDir, tempName);
    entry.tempPath = tempPath;
    tempPaths.add(tempPath);

    stream.on('limit', () => {
      tooLarge = true;
    });

    writes.push(
      pipeline(stream, createWriteStream(tempPath, { flags: 'wx' })).catch((error: unknown) => {
        requestError ??= error instanceof Error ? error : new Error('The upload could not be written.');
      }),
    );
  });

  busboy.on('error', (error: unknown) => {
    requestError ??= error instanceof Error ? error : new Error('The upload could not be parsed.');
  });

  const finished = new Promise<void>((resolve, reject) => {
    busboy.once('finish', resolve);
    busboy.once('error', reject);
    // A disconnected client / a destroyed source stream must reject, not hang.
    request.signal.addEventListener('abort', () => reject(new Error('The upload was interrupted.')), {
      once: true,
    });
  });
  // The promise may reject before it is awaited (pipeline usually rejects first).
  finished.catch(() => {});

  try {
    await pipeline(Readable.fromWeb(request.body as Parameters<typeof Readable.fromWeb>[0]), busboy);
    await Promise.all(writes);
    await finished;
  } catch (error) {
    requestError ??= error instanceof Error ? error : new Error('The upload failed.');
  }

  try {
    if (tooLarge) throw new UploadTooLargeError(maxBytes);
    if (requestError) throw requestError;
    if (received.length === 0) return { items: [] };

    const destination = destinationPath(fields.destination ?? '');
    const destinationAbsolute = resolveAndCheck(musicDir, destination);
    const destinationInfo = await stat(destinationAbsolute).catch(() => null);
    if (!destinationInfo?.isDirectory()) throw new ItemNotFoundError(destination);

    const conflict: ConflictStrategy | undefined =
      fields.conflict === undefined ? undefined : conflictStrategySchema.parse(fields.conflict);
    const paths = parsePaths(fields.paths);
    const items: BulkItem[] = [];

    for (const [index, file] of received.entries()) {
      if (file.discarded) continue;
      const relative = uploadRelativePath(paths[index] ?? assertSafeName(file.name));
      const target = joinRelative(destination, relative);
      const targetAbsolute = resolveAndCheck(musicDir, target);

      if (!isSupportedAudioFile(target)) {
        if (file.tempPath) await rm(file.tempPath, { force: true });
        push(items, target, 'skipped', 'Not a supported audio file.');
        continue;
      }

      let finalTarget = target;
      if (existsSync(targetAbsolute)) {
        if (conflict === undefined) {
          throw new ConflictError(
            `"${path.posix.basename(target)}" already exists in ${
              destination === '' ? 'the music folder' : `"${destination}"`
            }.`,
            relative,
            destination,
          );
        }
        if (conflict === 'skip') {
          if (file.tempPath) await rm(file.tempPath, { force: true });
          push(items, target, 'skipped', 'A file with this name already exists.');
          continue;
        }
        if (conflict === 'keepBoth') {
          finalTarget = uniqueName(musicDir, target);
        } else {
          await rm(targetAbsolute, { force: true });
          reconcileDeleted(db, [target]);
        }
      }

      const finalAbsolute = resolveAndCheck(musicDir, finalTarget);
      await mkdir(path.dirname(finalAbsolute), { recursive: true });
      if (file.tempPath === null) throw new Error('The upload was lost before it could be saved.');
      await rename(file.tempPath, finalAbsolute);
      if (file.tempPath) tempPaths.delete(file.tempPath);

      await indexUploadedFile(db, musicDir, finalTarget, {
        ...(options.autoLookup === undefined ? {} : { autoLookup: options.autoLookup }),
      });
      push(items, finalTarget, 'done');
    }

    return { items };
  } finally {
    // Whatever was not moved into the library is a partial file: never leave it.
    await Promise.all([...tempPaths].map((tempPath) => rm(tempPath, { force: true })));
  }
}
