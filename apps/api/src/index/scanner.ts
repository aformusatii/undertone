import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/client.ts';
import { type NewTrackRow, playlistEntries, type TrackRow, tracks } from '../db/schema.ts';
import { resolveAndCheck } from '../lib/path-safety.ts';
import { fingerprintFile } from './fingerprint.ts';
import { markPlaylistEntriesUnavailable, recoverPlaylistEntries } from './playlist-availability.ts';
import { fallbackTags, isSupportedAudioFile, readTrackTags, type TrackTags } from './tag-reader.ts';

/**
 * Library indexing (FR-010–013). The folder on disk is the source of truth:
 * a scan compares the disk against the Track table and applies the minimum
 * diff — add, move (same fingerprint at a new path; the Track.id survives so
 * playlists, metadata edits and history stay attached), update (same path,
 * changed content) or remove.
 */

export type ScanSummary = {
  added: number;
  moved: number;
  removed: number;
  updated: number;
  total: number;
};

export type ScanProgress = { done: number; total: number };

export type ScanOptions = {
  db: Db;
  musicDir: string;
  /** Injectable clock, so tests are deterministic. */
  now?: () => Date;
  onProgress?: (progress: ScanProgress) => void;
};

type DiskFile = { path: string; name: string; size: number; mtimeMs: number };

/** Lowercase, accent-stripped text used by as-you-type search (FR-052). */
export function normalizeForSearch(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/** Title fallback when a file has no title tag: the file name without extension. */
export function titleFromFileName(fileName: string): string {
  const extension = path.extname(fileName);
  return extension === '' ? fileName : fileName.slice(0, -extension.length);
}

export function buildSearchText(
  tags: Pick<
    TrackTags,
    'tagTitle' | 'tagArtist' | 'tagAlbum' | 'tagAlbumArtist' | 'tagGenre' | 'tagYear' | 'tagComposer'
  >,
  fileName: string,
  folder: string,
): string {
  const parts = [
    tags.tagTitle,
    titleFromFileName(fileName),
    tags.tagArtist,
    tags.tagAlbum,
    tags.tagAlbumArtist,
    tags.tagGenre,
    tags.tagYear,
    tags.tagComposer,
    fileName,
    folder,
  ];
  return normalizeForSearch(parts.filter((part): part is string => Boolean(part)).join(' '));
}

/**
 * Walks the music folder for supported audio files, skipping dot-files and
 * dot-folders. Symlinked folders are not followed (loop safety); a symlinked
 * file is included only when it resolves inside the music folder.
 */
export async function listAudioFiles(musicDir: string): Promise<DiskFile[]> {
  const files: DiskFile[] = [];

  async function walk(relative: string): Promise<void> {
    const absoluteDir = relative === '' ? musicDir : path.join(musicDir, relative);
    const entries = await readdir(absoluteDir, { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));

    for (const entry of entries) {
      if (entry.name.startsWith('.')) continue;
      const relativePath = relative === '' ? entry.name : `${relative}/${entry.name}`;

      if (entry.isDirectory()) {
        await walk(relativePath);
        continue;
      }
      if (!isSupportedAudioFile(entry.name)) continue;

      const absolutePath = path.join(musicDir, relativePath);
      let stats: Awaited<ReturnType<typeof stat>>;
      try {
        resolveAndCheck(musicDir, relativePath);
        stats = await stat(absolutePath);
      } catch {
        continue; // symlink escaping the folder or an unreadable entry
      }
      if (!stats.isFile()) continue;
      files.push({ path: relativePath, name: entry.name, size: stats.size, mtimeMs: stats.mtimeMs });
    }
  }

  await walk('');
  return files;
}

async function readTagsOrFallback(absolutePath: string, fileName: string): Promise<TrackTags> {
  try {
    return await readTrackTags(absolutePath);
  } catch {
    // A corrupt or exotic file is still listed, with filename metadata only.
    return fallbackTags(fileName);
  }
}

function fileColumns(file: DiskFile, tags: TrackTags, folder: string): Omit<NewTrackRow, 'addedAt'> {
  return {
    path: file.path,
    name: file.name,
    size: file.size,
    mtimeMs: file.mtimeMs,
    format: tags.format,
    durationMs: tags.durationMs,
    bitrateKbps: tags.bitrateKbps,
    sampleRate: tags.sampleRate,
    tagTitle: tags.tagTitle,
    tagArtist: tags.tagArtist,
    tagAlbum: tags.tagAlbum,
    tagAlbumArtist: tags.tagAlbumArtist,
    tagTrackNo: tags.tagTrackNo,
    tagDiscNo: tags.tagDiscNo,
    tagYear: tags.tagYear,
    tagGenre: tags.tagGenre,
    tagComposer: tags.tagComposer,
    tagComment: tags.tagComment,
    searchText: buildSearchText(tags, file.name, folder),
    contentHash: '', // filled by the caller, which has already read the file
    modifiedAt: new Date(file.mtimeMs).toISOString(),
  };
}

function folderOf(relativePath: string): string {
  const folder = path.posix.dirname(relativePath);
  return folder === '.' ? '' : folder;
}

/** Snapshot kept by the watcher so a rename can keep the same Track.id. */
export type RestoreInfo = {
  id: number;
  addedAt: string;
  playCount: number;
  lastPlayedAt: string | null;
};

/** Indexes one file (watcher / upload path). Returns what changed. */
export async function indexFile(
  db: Db,
  musicDir: string,
  relativePath: string,
  options: { now?: () => Date; restoreByHash?: (hash: string) => RestoreInfo | null } = {},
): Promise<{ status: 'added' | 'updated' | 'unchanged'; trackId: number | null }> {
  if (!isSupportedAudioFile(relativePath)) return { status: 'unchanged', trackId: null };

  const absolute = resolveAndCheck(musicDir, relativePath);
  const stats = await stat(absolute);
  const name = path.posix.basename(relativePath);
  const existing = db.select().from(tracks).where(eq(tracks.path, relativePath)).get();

  if (existing && existing.size === stats.size && existing.mtimeMs === stats.mtimeMs) {
    return { status: 'unchanged', trackId: existing.id };
  }

  const hash = await fingerprintFile(absolute);
  const tags = await readTagsOrFallback(absolute, name);
  const stamp = (options.now ?? (() => new Date()))().toISOString();
  const columns = fileColumns(
    { path: relativePath, name, size: stats.size, mtimeMs: stats.mtimeMs },
    tags,
    folderOf(relativePath),
  );

  if (existing) {
    db.update(tracks)
      .set({ ...columns, contentHash: hash })
      .where(eq(tracks.id, existing.id))
      .run();
    return { status: 'updated', trackId: existing.id };
  }

  const restore = options.restoreByHash?.(hash) ?? null;
  if (restore) {
    // External rename/return: reuse the old id so playlists, metadata edits and
    // history stay attached; entries for it become available again.
    db.insert(tracks)
      .values({
        ...columns,
        contentHash: hash,
        id: restore.id,
        addedAt: restore.addedAt,
        playCount: restore.playCount,
        lastPlayedAt: restore.lastPlayedAt,
      })
      .run();
    db.update(playlistEntries)
      .set({ unavailable: false, recoveryHash: null, recoveryPath: null })
      .where(eq(playlistEntries.trackId, restore.id))
      .run();
    recoverPlaylistEntries(db);
    return { status: 'added', trackId: restore.id };
  }

  const inserted = db
    .insert(tracks)
    .values({ ...columns, contentHash: hash, addedAt: stamp, playCount: 0, lastPlayedAt: null })
    .returning({ id: tracks.id })
    .get();
  recoverPlaylistEntries(db);
  return { status: 'added', trackId: inserted?.id ?? null };
}

export async function scanLibrary(options: ScanOptions): Promise<ScanSummary> {
  const { db, musicDir, onProgress } = options;
  const stamp = (options.now ?? (() => new Date()))().toISOString();

  const diskFiles = await listAudioFiles(musicDir);
  const existingRows = db.select().from(tracks).all();
  const rowByPath = new Map(existingRows.map((row) => [row.path, row]));
  const diskPaths = new Set(diskFiles.map((file) => file.path));

  const summary: ScanSummary = { added: 0, moved: 0, removed: 0, updated: 0, total: diskFiles.length };
  const newFiles: DiskFile[] = [];
  let done = 0;

  // 1. Files already known at the same path: unchanged, or updated in place.
  for (const file of diskFiles) {
    const row = rowByPath.get(file.path);
    if (!row) {
      newFiles.push(file);
      continue;
    }
    if (row.size === file.size && row.mtimeMs === file.mtimeMs) {
      done++;
      onProgress?.({ done, total: diskFiles.length });
      continue;
    }

    const absolute = resolveAndCheck(musicDir, file.path);
    const hash = await fingerprintFile(absolute);
    const tags = await readTagsOrFallback(absolute, file.name);
    db.update(tracks)
      .set({ ...fileColumns(file, tags, folderOf(file.path)), contentHash: hash })
      .where(eq(tracks.id, row.id))
      .run();
    summary.updated++;
    done++;
    onProgress?.({ done, total: diskFiles.length });
  }

  // 2. Rows whose path disappeared are candidates for a move (fingerprint match)
  //    or a removal; new files are matched against them.
  const removedRows = existingRows.filter((row) => !diskPaths.has(row.path));
  const removedByHash = new Map<string, TrackRow[]>();
  for (const row of removedRows) {
    const bucket = removedByHash.get(row.contentHash) ?? [];
    bucket.push(row);
    removedByHash.set(row.contentHash, bucket);
  }

  for (const file of newFiles) {
    const absolute = resolveAndCheck(musicDir, file.path);
    const hash = await fingerprintFile(absolute);
    const tags = await readTagsOrFallback(absolute, file.name);
    const columns = { ...fileColumns(file, tags, folderOf(file.path)), contentHash: hash };

    const candidates = removedByHash.get(hash);
    const match = candidates?.shift();
    if (match) {
      // External move/rename: keep the id, update the location and hints.
      db.update(tracks).set(columns).where(eq(tracks.id, match.id)).run();
      summary.moved++;
    } else {
      db.insert(tracks)
        .values({ ...columns, addedAt: stamp, playCount: 0, lastPlayedAt: null })
        .run();
      summary.added++;
    }
    done++;
    onProgress?.({ done, total: diskFiles.length });
  }

  // 3. Whatever is left is gone from disk: remove the Track (metadata edits
  //    cascade) and mark playlist entries unavailable instead of losing them.
  for (const row of removedRows) {
    const bucket = removedByHash.get(row.contentHash);
    const consumedByMove = bucket !== undefined && !bucket.includes(row);
    if (consumedByMove) continue;
    markPlaylistEntriesUnavailable(db, [row]);
    db.delete(tracks).where(eq(tracks.id, row.id)).run();
    summary.removed++;
  }

  // A file that returned after this scan (or an earlier external copy) makes
  // its playlist entries available again by content (US6 acceptance 7).
  recoverPlaylistEntries(db);

  return summary;
}
