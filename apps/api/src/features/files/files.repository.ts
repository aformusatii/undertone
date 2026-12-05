import type { Dirent } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import type { FolderEntry, FolderList, FolderTree, Track } from '@app/shared';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { type TrackRow, tracks } from '../../db/schema.ts';
import { indexFile, titleFromFileName } from '../../index/scanner.ts';
import { isSupportedAudioFile } from '../../index/tag-reader.ts';
import { resolveAndCheck } from '../../lib/path-safety.ts';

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
