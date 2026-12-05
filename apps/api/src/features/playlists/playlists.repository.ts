import type { Dirent } from 'node:fs';
import { readdir, stat } from 'node:fs/promises';
import path from 'node:path';
import type { DuplicateStrategy, Playlist, PlaylistEntry, PlaylistSummary, Track } from '@app/shared';
import { and, eq, inArray, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { type PlaylistRow, playlistEntries, playlists, type TrackRow, tracks } from '../../db/schema.ts';
import { indexFile } from '../../index/scanner.ts';
import { isSupportedAudioFile } from '../../index/tag-reader.ts';
import { resolveAndCheck } from '../../lib/path-safety.ts';
import { effectiveTracks } from '../tracks/tracks.repository.ts';

/**
 * Playlists (US6, FR-060–064). The files stay the source of truth: a playlist
 * is only an ordered list of track references in the database, so renaming or
 * deleting a playlist never touches audio (constitution I/VI).
 *
 * Count and total duration are derived on every read (data-model.md §3). An
 * entry whose file disappeared stays in place as `unavailable` so it can
 * recover; unavailable entries count as rows but add no duration.
 */

export class PlaylistNotFoundError extends Error {
  constructor(playlistId: number) {
    super(`Playlist ${playlistId} was not found.`);
    this.name = 'PlaylistNotFoundError';
  }
}

export class PlaylistNameConflictError extends Error {
  constructor(name: string) {
    super(`A playlist named "${name}" already exists.`);
    this.name = 'PlaylistNameConflictError';
  }
}

export class PlaylistTracksNotFoundError extends Error {
  constructor() {
    super('Some of the selected tracks no longer exist.');
    this.name = 'PlaylistTracksNotFoundError';
  }
}

export class PlaylistOrderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlaylistOrderError';
  }
}

export class PlaylistFolderNotFoundError extends Error {
  constructor(relativePath: string) {
    super(`Folder "${relativePath || '/'}" was not found.`);
    this.name = 'PlaylistFolderNotFoundError';
  }
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

function stamp(): string {
  return new Date().toISOString();
}

function playlistRow(db: Db, playlistId: number): PlaylistRow {
  const row = db.select().from(playlists).where(eq(playlists.id, playlistId)).get();
  if (!row) throw new PlaylistNotFoundError(playlistId);
  return row;
}

function entryRows(db: Db, playlistId: number) {
  return db
    .select()
    .from(playlistEntries)
    .where(eq(playlistEntries.playlistId, playlistId))
    .orderBy(sql`${playlistEntries.position} ASC`)
    .all();
}

function rowsById(db: Db, entryList: ReturnType<typeof entryRows>): Map<number, Track> {
  const ids = [...new Set(entryList.map((entry) => entry.trackId))];
  if (ids.length === 0) return new Map();
  const trackRows = db.select().from(tracks).where(inArray(tracks.id, ids)).all();
  return new Map(effectiveTracks(db, trackRows).map((track) => [track.id, track]));
}

function summaryOf(
  row: PlaylistRow,
  entries: ReturnType<typeof entryRows>,
  byId: Map<number, Track>,
): PlaylistSummary {
  const totalDurationMs = entries.reduce((sum, entry) => {
    if (entry.unavailable) return sum;
    return sum + (byId.get(entry.trackId)?.durationMs ?? 0);
  }, 0);

  return {
    id: row.id,
    name: row.name,
    trackCount: entries.length,
    totalDurationMs,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

export function getPlaylist(db: Db, playlistId: number): Playlist {
  const row = playlistRow(db, playlistId);
  const entries = entryRows(db, playlistId);
  const byId = rowsById(db, entries);

  const playlistEntriesOut: PlaylistEntry[] = entries.map((entry) => {
    const track = byId.get(entry.trackId) ?? null;
    // A missing Track row is authoritative: the file is gone even if a legacy
    // row forgot the flag, so nobody offers an unplayable entry as available.
    const unavailable = entry.unavailable || track === null;
    return {
      id: entry.id,
      position: entry.position,
      unavailable,
      track: unavailable ? null : track,
      unavailablePath: unavailable ? entry.recoveryPath : null,
    };
  });

  return { ...summaryOf(row, entries, byId), entries: playlistEntriesOut };
}

export function listPlaylists(db: Db): PlaylistSummary[] {
  const rows = db.select().from(playlists).all();
  // Numeric, case-insensitive order so "(copy)" comes before "(copy 2)".
  rows.sort((left, right) => collator.compare(left.name, right.name));
  return rows.map((row) => {
    const entries = entryRows(db, row.id);
    return summaryOf(row, entries, rowsById(db, entries));
  });
}

function isNameTaken(db: Db, name: string): boolean {
  return (
    db
      .select({ id: playlists.id })
      .from(playlists)
      .where(sql`${playlists.name} = ${name} COLLATE NOCASE`)
      .get() !== undefined
  );
}

/** "Road trip" → "Road trip (copy)" → "Road trip (copy 2)" … */
function copyName(db: Db, name: string): string {
  for (let counter = 1; counter < 1_000; counter++) {
    const candidate = counter === 1 ? `${name} (copy)` : `${name} (copy ${counter})`;
    if (!isNameTaken(db, candidate)) return candidate;
  }
  throw new PlaylistNameConflictError(name);
}

export function createPlaylist(db: Db, name: string): Playlist {
  if (isNameTaken(db, name)) throw new PlaylistNameConflictError(name);
  const at = stamp();
  const row = db.insert(playlists).values({ name, createdAt: at, updatedAt: at }).returning().get();
  if (!row) throw new Error('Could not create the playlist');
  return getPlaylist(db, row.id);
}

export function renamePlaylist(db: Db, playlistId: number, name: string): Playlist {
  playlistRow(db, playlistId);
  const existing = db
    .select({ id: playlists.id })
    .from(playlists)
    .where(sql`${playlists.name} = ${name} COLLATE NOCASE`)
    .get();
  if (existing && existing.id !== playlistId) throw new PlaylistNameConflictError(name);

  db.update(playlists).set({ name, updatedAt: stamp() }).where(eq(playlists.id, playlistId)).run();
  return getPlaylist(db, playlistId);
}

export function duplicatePlaylist(db: Db, playlistId: number): Playlist {
  const source = playlistRow(db, playlistId);
  const name = copyName(db, source.name);
  const at = stamp();
  const copy = db.insert(playlists).values({ name, createdAt: at, updatedAt: at }).returning().get();
  if (!copy) throw new Error('Could not duplicate the playlist');

  for (const entry of entryRows(db, playlistId)) {
    db.insert(playlistEntries)
      .values({
        playlistId: copy.id,
        trackId: entry.trackId,
        position: entry.position,
        unavailable: entry.unavailable,
        recoveryHash: entry.recoveryHash,
        recoveryPath: entry.recoveryPath,
      })
      .run();
  }
  return getPlaylist(db, copy.id);
}

export function deletePlaylist(db: Db, playlistId: number): void {
  playlistRow(db, playlistId);
  // Entries cascade. Files are never touched (FR-060).
  db.delete(playlists).where(eq(playlists.id, playlistId)).run();
}

/** Appends tracks at the end; `skip` leaves out ones already in the playlist. */
export function addPlaylistEntries(
  db: Db,
  playlistId: number,
  trackIds: number[],
  duplicate: DuplicateStrategy = 'add',
): Playlist {
  playlistRow(db, playlistId);

  const wanted = [...new Set(trackIds)];
  const found = db.select({ id: tracks.id }).from(tracks).where(inArray(tracks.id, wanted)).all();
  if (found.length !== wanted.length) throw new PlaylistTracksNotFoundError();

  const current = entryRows(db, playlistId);
  const present = new Set(current.map((entry) => entry.trackId));
  const toAdd = duplicate === 'skip' ? wanted.filter((id) => !present.has(id)) : wanted;

  const firstPosition = current.reduce((max, entry) => Math.max(max, entry.position + 1), 0);
  toAdd.forEach((trackId, index) => {
    db.insert(playlistEntries)
      .values({ playlistId, trackId, position: firstPosition + index, unavailable: false })
      .run();
  });

  if (toAdd.length > 0) {
    db.update(playlists).set({ updatedAt: stamp() }).where(eq(playlists.id, playlistId)).run();
  }
  return getPlaylist(db, playlistId);
}

/** Renumbers the remaining rows 0..n-1. Ascending order never collides. */
function compactPositions(db: Db, playlistId: number): void {
  entryRows(db, playlistId).forEach((entry, index) => {
    if (entry.position !== index) {
      db.update(playlistEntries).set({ position: index }).where(eq(playlistEntries.id, entry.id)).run();
    }
  });
}

export function removePlaylistEntries(db: Db, playlistId: number, entryIds: number[]): Playlist {
  playlistRow(db, playlistId);
  db.delete(playlistEntries)
    .where(and(eq(playlistEntries.playlistId, playlistId), inArray(playlistEntries.id, entryIds)))
    .run();
  compactPositions(db, playlistId);
  db.update(playlists).set({ updatedAt: stamp() }).where(eq(playlists.id, playlistId)).run();
  return getPlaylist(db, playlistId);
}

/** `entryIds` must be the complete new order of this playlist's entries. */
export function reorderPlaylistEntries(db: Db, playlistId: number, entryIds: number[]): Playlist {
  playlistRow(db, playlistId);
  const current = entryRows(db, playlistId);
  const currentIds = new Set(current.map((entry) => entry.id));
  const unique = new Set(entryIds);
  const sameSet =
    entryIds.length === current.length &&
    unique.size === entryIds.length &&
    entryIds.every((id) => currentIds.has(id));
  if (!sameSet) {
    throw new PlaylistOrderError('The new order must contain every entry of this playlist exactly once.');
  }

  // Two phases so the UNIQUE(playlistId, position) index is never violated
  // halfway through a swap.
  db.update(playlistEntries)
    .set({ position: sql`${playlistEntries.position} + 1000000` })
    .where(eq(playlistEntries.playlistId, playlistId))
    .run();
  entryIds.forEach((entryId, index) => {
    db.update(playlistEntries)
      .set({ position: index })
      .where(and(eq(playlistEntries.id, entryId), eq(playlistEntries.playlistId, playlistId)))
      .run();
  });
  db.update(playlists).set({ updatedAt: stamp() }).where(eq(playlists.id, playlistId)).run();
  return getPlaylist(db, playlistId);
}

export function removeUnavailableEntries(db: Db, playlistId: number): Playlist {
  playlistRow(db, playlistId);
  const unavailable = entryRows(db, playlistId).filter((entry) => entry.unavailable);
  if (unavailable.length > 0) {
    db.delete(playlistEntries)
      .where(
        and(
          eq(playlistEntries.playlistId, playlistId),
          inArray(
            playlistEntries.id,
            unavailable.map((entry) => entry.id),
          ),
        ),
      )
      .run();
    compactPositions(db, playlistId);
    db.update(playlists).set({ updatedAt: stamp() }).where(eq(playlists.id, playlistId)).run();
  }
  return getPlaylist(db, playlistId);
}

function joinRelative(base: string, name: string): string {
  return base === '' ? name : `${base}/${name}`;
}

/**
 * Recursive expansion in folder display order: this folder's audio files
 * (Title, then file name — the same order the folder view shows) followed by
 * each sub-folder in name order. Dot-entries and non-audio files are skipped.
 */
async function tracksInFolder(db: Db, musicDir: string, folder: string): Promise<number[]> {
  let entries: Dirent[];
  try {
    entries = await readdir(resolveAndCheck(musicDir, folder), { withFileTypes: true });
  } catch {
    throw new PlaylistFolderNotFoundError(folder);
  }

  const fileNames = entries
    .filter((entry) => entry.isFile() && isSupportedAudioFile(entry.name))
    .map((entry) => entry.name)
    .sort((left, right) => collator.compare(left, right));
  const folderNames = entries
    .filter((entry) => entry.isDirectory() && !entry.name.startsWith('.'))
    .map((entry) => entry.name)
    .sort((left, right) => collator.compare(left, right));

  const indexed: TrackRow[] = [];
  for (const fileName of fileNames) {
    const relative = joinRelative(folder, fileName);
    try {
      const result = await indexFile(db, musicDir, relative);
      if (result.trackId === null) continue;
      const row = db.select().from(tracks).where(eq(tracks.id, result.trackId)).get();
      if (row) indexed.push(row);
    } catch {
      // The file vanished between readdir and read: it is simply not added.
    }
  }

  const ordered = effectiveTracks(db, indexed);
  ordered.sort(
    (left, right) => collator.compare(left.title, right.title) || collator.compare(left.name, right.name),
  );

  const ids = ordered.map((track) => track.id);
  for (const folderName of folderNames) {
    ids.push(...(await tracksInFolder(db, musicDir, joinRelative(folder, folderName))));
  }
  return ids;
}

export async function createPlaylistFromFolder(
  db: Db,
  musicDir: string,
  folder: string,
  name?: string,
): Promise<Playlist> {
  const info = await stat(resolveAndCheck(musicDir, folder)).catch(() => null);
  if (!info?.isDirectory()) throw new PlaylistFolderNotFoundError(folder);

  const playlistName = name ?? (folder === '' ? 'Music' : path.posix.basename(folder));
  if (isNameTaken(db, playlistName)) throw new PlaylistNameConflictError(playlistName);

  const trackIds = await tracksInFolder(db, musicDir, folder);
  const at = stamp();
  const row = db
    .insert(playlists)
    .values({ name: playlistName, createdAt: at, updatedAt: at })
    .returning()
    .get();
  if (!row) throw new Error('Could not create the playlist');

  trackIds.forEach((trackId, index) => {
    db.insert(playlistEntries)
      .values({ playlistId: row.id, trackId, position: index, unavailable: false })
      .run();
  });
  return getPlaylist(db, row.id);
}
