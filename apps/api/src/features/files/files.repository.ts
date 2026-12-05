import type { Dirent } from 'node:fs';
import { existsSync } from 'node:fs';
import { mkdir, readdir, rename, rm, stat } from 'node:fs/promises';
import path from 'node:path';
import type {
  BulkItem,
  BulkResult,
  ConflictStrategy,
  DeletePreview,
  FolderEntry,
  FolderList,
  FolderTree,
  OperationResult,
  Track,
} from '@app/shared';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { type TrackRow, tracks } from '../../db/schema.ts';
import { reconcileDeleted, reconcileMoved } from '../../index/reconcile-operation.ts';
import { indexFile, titleFromFileName } from '../../index/scanner.ts';
import { isSupportedAudioFile } from '../../index/tag-reader.ts';
import { assertSafeName, resolveAndCheck } from '../../lib/path-safety.ts';

/**
 * Folder browsing (FR-020, US1). The folder on disk is the source of truth:
 * the listing reads the real directory and joins it to the index for metadata.
 * A file that the background scan has not reached yet is indexed on demand, so
 * browsing never hides music that is already on disk.
 */

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export class FolderNotFoundError extends Error {
  constructor(relativePath: string) {
    super(`Folder "${relativePath || '/'}" was not found.`);
    this.name = 'FolderNotFoundError';
  }
}

/** Deep enough for real libraries, shallow enough to stay quick and loop-free. */
const MAX_TREE_DEPTH = 12;

function isNotFound(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error.code === 'ENOENT' || error.code === 'ENOTDIR')
  );
}

function joinRelative(base: string, name: string): string {
  return base === '' ? name : `${base}/${name}`;
}

function visibleFolders(entries: Dirent[]): Dirent[] {
  return entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .sort((a, b) => collator.compare(a.name, b.name));
}

function integerOrNull(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Effective display values (tag → file name fallback for Title). */
export function toTrack(row: TrackRow): Track {
  return {
    id: row.id,
    path: row.path,
    name: row.name,
    format: row.format,
    durationMs: row.durationMs,
    size: row.size,
    bitrateKbps: row.bitrateKbps,
    sampleRate: row.sampleRate,
    title: row.tagTitle ?? titleFromFileName(row.name),
    artist: row.tagArtist,
    album: row.tagAlbum,
    albumArtist: row.tagAlbumArtist,
    trackNo: integerOrNull(row.tagTrackNo),
    discNo: integerOrNull(row.tagDiscNo),
    year: integerOrNull(row.tagYear),
    genre: row.tagGenre,
    composer: row.tagComposer,
    playCount: row.playCount,
    lastPlayedAt: row.lastPlayedAt,
    addedAt: row.addedAt,
    modifiedAt: row.modifiedAt,
  };
}

async function countAudioFiles(absoluteFolder: string): Promise<number> {
  try {
    const entries = await readdir(absoluteFolder, { withFileTypes: true });
    return entries.filter((entry) => entry.isFile() && isSupportedAudioFile(entry.name)).length;
  } catch {
    return 0;
  }
}

/** Finds or creates the index row for a file that is already on disk. */
async function indexedRow(db: Db, musicDir: string, relativePath: string): Promise<TrackRow | null> {
  try {
    const result = await indexFile(db, musicDir, relativePath);
    if (result.trackId === null) return null;
    return db.select().from(tracks).where(eq(tracks.id, result.trackId)).get() ?? null;
  } catch {
    // The file vanished between readdir and stat: it is simply not listed.
    return null;
  }
}

export async function listFolder(db: Db, musicDir: string, relativePath: string): Promise<FolderList> {
  const absolute = resolveAndCheck(musicDir, relativePath);

  let entries: Dirent[];
  try {
    entries = await readdir(absolute, { withFileTypes: true });
  } catch (error) {
    if (isNotFound(error)) throw new FolderNotFoundError(relativePath);
    throw error;
  }

  const folders: FolderEntry[] = [];
  for (const entry of visibleFolders(entries)) {
    folders.push({
      name: entry.name,
      path: joinRelative(relativePath, entry.name),
      trackCount: await countAudioFiles(path.join(absolute, entry.name)),
    });
  }

  const fileNames = entries
    .filter((entry) => entry.isFile() && isSupportedAudioFile(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => collator.compare(a, b));
  const relativeFiles = fileNames.map((name) => joinRelative(relativePath, name));

  const existing =
    relativeFiles.length === 0
      ? []
      : db.select().from(tracks).where(inArray(tracks.path, relativeFiles)).all();
  const byPath = new Map(existing.map((row) => [row.path, row]));

  const files: Track[] = [];
  for (const relativeFile of relativeFiles) {
    const row = byPath.get(relativeFile) ?? (await indexedRow(db, musicDir, relativeFile));
    if (row) files.push(toTrack(row));
  }
  files.sort(
    (left, right) => collator.compare(left.title, right.title) || collator.compare(left.name, right.name),
  );

  const parent =
    relativePath === ''
      ? null
      : path.posix.dirname(relativePath) === '.'
        ? ''
        : path.posix.dirname(relativePath);

  return { path: relativePath, parent, folders, files };
}

async function buildTree(absolute: string, relativePath: string, depth: number): Promise<FolderTree> {
  const name = relativePath === '' ? 'Music' : path.posix.basename(relativePath);
  if (depth >= MAX_TREE_DEPTH) return { name, path: relativePath, children: [] };

  let entries: Dirent[] = [];
  try {
    entries = await readdir(absolute, { withFileTypes: true });
  } catch {
    return { name, path: relativePath, children: [] };
  }

  const children: FolderTree[] = [];
  for (const entry of visibleFolders(entries)) {
    children.push(
      await buildTree(path.join(absolute, entry.name), joinRelative(relativePath, entry.name), depth + 1),
    );
  }
  return { name, path: relativePath, children };
}

export async function getFolderTree(musicDir: string): Promise<FolderTree> {
  const root = path.resolve(musicDir);
  resolveAndCheck(musicDir, '');
  return buildTree(root, '', 0);
}

// ---------------------------------------------------------------------------
// File mutations (US3, FR-021–FR-026). Real file operations, always confined
// to MUSIC_DIR. A failed item never stops the rest of a bulk operation; every
// successful operation reconciles the index immediately (watcher suppressed).
// ---------------------------------------------------------------------------

/** The item is already there; the owner must choose replace/keepBoth/skip. */
export class ConflictError extends Error {
  readonly path: string;
  readonly destination: string | null;

  constructor(message: string, itemPath: string, destination: string | null) {
    super(message);
    this.name = 'ConflictError';
    this.path = itemPath;
    this.destination = destination;
  }
}

/** A file or folder that should exist does not. */
export class ItemNotFoundError extends Error {
  constructor(relativePath: string) {
    super(`"${relativePath}" was not found.`);
    this.name = 'ItemNotFoundError';
  }
}

async function pathExists(absolute: string): Promise<boolean> {
  try {
    await stat(absolute);
    return true;
  } catch {
    return false;
  }
}

async function isDirectory(absolute: string): Promise<boolean> {
  try {
    return (await stat(absolute)).isDirectory();
  } catch {
    return false;
  }
}

function parentOf(relativePath: string): string {
  const parent = path.posix.dirname(relativePath);
  return parent === '.' ? '' : parent;
}

/** "Song.mp3" → "Song (2).mp3"; folders get " (2)" too. Never overwrites. */
export function uniqueName(musicDir: string, relativePath: string): string {
  const parent = parentOf(relativePath);
  const name = path.posix.basename(relativePath);
  const extension = path.posix.extname(name);
  const stem = extension === '' ? name : name.slice(0, -extension.length);

  for (let counter = 2; counter < 1_000; counter++) {
    const candidate = joinRelative(parent, `${stem} (${counter})${extension}`);
    if (!existsSync(resolveAndCheck(musicDir, candidate))) {
      return candidate;
    }
  }
  throw new ConflictError('Could not find a free name for "keep both".', relativePath, null);
}

export async function createFolder(
  musicDir: string,
  parentPath: string,
  rawName: string,
): Promise<{ path: string }> {
  const name = assertSafeName(rawName);
  const parentAbsolute = resolveAndCheck(musicDir, parentPath);
  if (!(await isDirectory(parentAbsolute))) throw new ItemNotFoundError(parentPath);

  const relativePath = joinRelative(parentPath, name);
  const absolute = resolveAndCheck(musicDir, relativePath);
  if (await pathExists(absolute)) {
    throw new ConflictError(`"${name}" already exists in this folder.`, relativePath, parentPath);
  }

  try {
    await mkdir(absolute);
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === 'ENOENT') {
      throw new ItemNotFoundError(parentPath);
    }
    throw error;
  }
  return { path: relativePath };
}

/**
 * Renames a file or folder in place. A file keeps its extension unless the new
 * name states one explicitly (spec acceptance 2).
 */
export async function renameItem(
  db: Db,
  musicDir: string,
  relativePath: string,
  rawNewName: string,
  conflict?: ConflictStrategy,
): Promise<OperationResult> {
  const sourceAbsolute = resolveAndCheck(musicDir, relativePath);
  const source = await stat(sourceAbsolute).catch(() => null);
  if (!source) throw new ItemNotFoundError(relativePath);

  let newName = assertSafeName(rawNewName);
  const oldName = path.posix.basename(relativePath);
  if (source.isFile()) {
    const oldExtension = path.posix.extname(oldName);
    if (oldExtension !== '' && path.posix.extname(newName) === '') {
      newName = `${newName}${oldExtension}`;
    }
  }

  const parent = parentOf(relativePath);
  let targetPath = joinRelative(parent, newName);
  if (targetPath === relativePath) {
    return { ok: true, message: 'The name did not change.', path: relativePath };
  }

  const targetAbsolute = resolveAndCheck(musicDir, targetPath);
  if (await pathExists(targetAbsolute)) {
    if (conflict === undefined) {
      throw new ConflictError(
        `"${newName}" already exists in ${parent === '' ? 'the music folder' : `"${parent}"`}.`,
        relativePath,
        parent,
      );
    }
    if (conflict === 'skip') {
      return { ok: false, message: `Skipped "${oldName}": the name is already taken.`, path: relativePath };
    }
    if (conflict === 'keepBoth') {
      targetPath = uniqueName(musicDir, targetPath);
    } else {
      await rm(targetAbsolute, { recursive: true, force: true });
      reconcileDeleted(db, [targetPath]);
    }
  }

  const finalAbsolute = resolveAndCheck(musicDir, targetPath);
  await rename(sourceAbsolute, finalAbsolute);
  reconcileMoved(db, relativePath, targetPath);

  return {
    ok: true,
    message: `Renamed to "${path.posix.basename(targetPath)}".`,
    path: targetPath,
  };
}

function conflictMessage(itemPath: string, destination: string): string {
  return `"${path.posix.basename(itemPath)}" already exists in ${
    destination === '' ? 'the music folder' : `"${destination}"`
  }.`;
}

/**
 * Moves a selection into `destination`. Conflicts are asked once for the whole
 * batch (409) so the owner can pick a strategy; with a strategy every item is
 * resolved independently and a failure never stops the rest (FR-025).
 */
export async function moveItems(
  db: Db,
  musicDir: string,
  items: string[],
  destination: string,
  conflict?: ConflictStrategy,
): Promise<BulkResult> {
  const destinationAbsolute = resolveAndCheck(musicDir, destination);
  if (!(await isDirectory(destinationAbsolute))) throw new ItemNotFoundError(destination);

  const sources = items.map((item) => ({
    item,
    absolute: resolveAndCheck(musicDir, item),
    target: joinRelative(destination, path.posix.basename(item)),
  }));

  // Ask before touching anything, so a cancelled conflict resolution leaves
  // the whole selection exactly as it was.
  if (conflict === undefined) {
    for (const source of sources) {
      if (!(await pathExists(source.absolute))) continue;
      if (await pathExists(resolveAndCheck(musicDir, source.target))) {
        throw new ConflictError(conflictMessage(source.item, destination), source.item, destination);
      }
    }
  }

  const results: BulkItem[] = [];
  for (const source of sources) {
    const push = (status: BulkItem['status'], reason: string | null = null, to?: string) =>
      results.push({ path: source.item, status, reason, ...(to === undefined ? {} : { to }) });

    if (!(await pathExists(source.absolute))) {
      push('failed', 'The item no longer exists.');
      continue;
    }
    if (source.item === destination || destination.startsWith(`${source.item}/`)) {
      push('failed', 'A folder cannot be moved into itself.');
      continue;
    }

    let target = source.target;
    const targetAbsolute = resolveAndCheck(musicDir, target);
    if (await pathExists(targetAbsolute)) {
      if (conflict === 'skip') {
        push('skipped', 'A file or folder with this name already exists.');
        continue;
      }
      if (conflict === 'keepBoth') {
        target = uniqueName(musicDir, target);
      } else if (conflict === 'replace') {
        await rm(targetAbsolute, { recursive: true, force: true });
        reconcileDeleted(db, [target]);
      } else {
        // Defensive: the pre-flight above should already have answered 409.
        push('failed', 'A file or folder with this name already exists.');
        continue;
      }
    }

    try {
      await rename(source.absolute, resolveAndCheck(musicDir, target));
      reconcileMoved(db, source.item, target);
      push('done', null, target);
    } catch (error) {
      push('failed', error instanceof Error ? error.message : 'The move failed.');
    }
  }

  return { items: results };
}

async function countTree(absolute: string, counts: DeletePreview): Promise<void> {
  const entries = await readdir(absolute, { withFileTypes: true });
  for (const entry of entries) {
    if (entry.isDirectory()) {
      counts.folders++;
      await countTree(path.join(absolute, entry.name), counts);
    } else {
      counts.files++;
    }
  }
}

/** Exact recursive counts for the delete confirmation (FR-024). */
export async function deletePreview(musicDir: string, paths: string[]): Promise<DeletePreview> {
  const counts: DeletePreview = { files: 0, folders: 0 };

  for (const relativePath of paths) {
    const absolute = resolveAndCheck(musicDir, relativePath);
    const info = await stat(absolute).catch(() => null);
    if (!info) throw new ItemNotFoundError(relativePath);
    if (info.isDirectory()) {
      counts.folders++;
      await countTree(absolute, counts);
    } else {
      counts.files++;
    }
  }
  return counts;
}

/** Permanent delete (no Trash, FR-024); index rows and playlist entries follow. */
export async function deleteItems(db: Db, musicDir: string, paths: string[]): Promise<BulkResult> {
  const results: BulkItem[] = [];

  for (const relativePath of paths) {
    try {
      const absolute = resolveAndCheck(musicDir, relativePath);
      if (!(await pathExists(absolute))) {
        results.push({ path: relativePath, status: 'failed', reason: 'The item no longer exists.' });
        continue;
      }
      await rm(absolute, { recursive: true, force: true });
      reconcileDeleted(db, [relativePath]);
      results.push({ path: relativePath, status: 'done' });
    } catch (error) {
      results.push({
        path: relativePath,
        status: 'failed',
        reason: error instanceof Error ? error.message : 'The delete failed.',
      });
    }
  }

  return { items: results };
}
