import type {
  Paginated,
  SearchQuery,
  SearchResult,
  Track,
  TrackListQuery,
  TrackSortField,
} from '@app/shared';
import { and, asc, type Column, eq, inArray, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { type TrackRow, trackFields, tracks } from '../../db/schema.ts';
import { normalizeForSearch, titleFromFileName } from '../../index/scanner.ts';

/**
 * The library query layer (US5, FR-050–053).
 *
 * Effective display values follow FR-051: manual edit → accepted lookup/AI →
 * automatic lookup → file tag → file name (Title only). A `track_fields` row is
 * unique per (trackId, field), so every override is a single COALESCE step; the
 * source only records where the value came from.
 *
 * Sorting uses a whitelist map from the client's `sortBy` value to a SQL
 * expression. No client string ever reaches the SQL text, and the sort key is
 * the SAME effective expression the UI displays, so "click a header" always
 * agrees with what the owner sees.
 */

type SortKey = { expression: SQL; text: boolean };

const isText = (expression: SQL): SortKey => ({ expression, text: true });
const isNumber = (expression: SQL): SortKey => ({ expression, text: false });

/** The stored override for one field, or NULL when the tag is authoritative. */
function overrideValue(field: string): SQL {
  return sql`(SELECT tf.value FROM track_fields AS tf WHERE tf.track_id = ${tracks.id} AND tf.field = ${field})`;
}

function effective(tagColumn: Column, field: string): SQL {
  return sql`COALESCE(${overrideValue(field)}, ${tagColumn})`;
}

/** `rock/1990s/song.mp3` + `song.mp3` → `rock/1990s`; a root file → ``. */
const folderExpression = sql`substr(${tracks.path}, 1, length(${tracks.path}) - length(${tracks.name}) - 1)`;

/** Filename without its extension, computed in SQL so Title sorts correctly. */
const titleExpression = sql`COALESCE(${overrideValue('title')}, ${tracks.tagTitle}, ut_filename_stem(${tracks.name}))`;

/**
 * Whitelist: the only place a sort field name is turned into SQL. Keep the ids
 * in sync with TRACK_SORT_FIELDS in packages/shared/src/track.schema.ts.
 */
const SORT_KEYS: Record<TrackSortField, () => SortKey> = {
  title: () => isText(titleExpression),
  artist: () => isText(effective(tracks.tagArtist, 'artist')),
  album: () => isText(effective(tracks.tagAlbum, 'album')),
  albumArtist: () => isText(effective(tracks.tagAlbumArtist, 'albumArtist')),
  trackNo: () => isNumber(sql`CAST(${effective(tracks.tagTrackNo, 'trackNo')} AS INTEGER)`),
  discNo: () => isNumber(sql`CAST(${effective(tracks.tagDiscNo, 'discNo')} AS INTEGER)`),
  year: () => isNumber(sql`CAST(${effective(tracks.tagYear, 'year')} AS INTEGER)`),
  genre: () => isText(effective(tracks.tagGenre, 'genre')),
  composer: () => isText(effective(tracks.tagComposer, 'composer')),
  duration: () => isNumber(sql`${tracks.durationMs}`),
  format: () => isText(sql`${tracks.format}`),
  bitrate: () => isNumber(sql`${tracks.bitrateKbps}`),
  sampleRate: () => isNumber(sql`${tracks.sampleRate}`),
  fileSize: () => isNumber(sql`${tracks.size}`),
  fileName: () => isText(sql`${tracks.name}`),
  folder: () => isText(folderExpression),
  dateAdded: () => isText(sql`${tracks.addedAt}`),
  dateModified: () => isText(sql`${tracks.modifiedAt}`),
  playCount: () => isNumber(sql`${tracks.playCount}`),
  lastPlayed: () => isText(sql`${tracks.lastPlayedAt}`),
};

function orderByFor(sortBy: TrackSortField, sortDir: 'asc' | 'desc'): SQL[] {
  const key = SORT_KEYS[sortBy]();
  const direction = sortDir === 'desc' ? sql.raw('DESC') : sql.raw('ASC');
  const collate = key.text ? sql.raw('COLLATE NOCASE') : sql.raw('');
  return [
    // Empty values sort last in both directions: a blank cell never crowds
    // out real metadata at the top of the table.
    sql`(${key.expression}) IS NULL`,
    sql`(${key.expression}) ${collate} ${direction}`,
    sql`${tracks.id} ASC`,
  ];
}

/** Escapes LIKE's wildcards so a typed `%` is literal text, not a pattern. */
function likePattern(value: string): string {
  const escaped = normalizeForSearch(value).replace(/[\\%_]/g, (character) => `\\${character}`);
  return `%${escaped}%`;
}

function searchCondition(query: string): SQL {
  // `search_text` is already lowercase and accent-stripped by the indexer.
  return sql`${tracks.searchText} LIKE ${likePattern(query)} ESCAPE '\\'`;
}

function filterConditions(query: Pick<TrackListQuery, 'artist' | 'album' | 'genre' | 'folder'>): SQL[] {
  const conditions: SQL[] = [];
  if (query.artist !== undefined) {
    conditions.push(sql`${effective(tracks.tagArtist, 'artist')} = ${query.artist} COLLATE NOCASE`);
  }
  if (query.album !== undefined) {
    conditions.push(sql`${effective(tracks.tagAlbum, 'album')} = ${query.album} COLLATE NOCASE`);
  }
  if (query.genre !== undefined) {
    conditions.push(sql`${effective(tracks.tagGenre, 'genre')} = ${query.genre} COLLATE NOCASE`);
  }
  if (query.folder !== undefined) {
    conditions.push(sql`${folderExpression} = ${query.folder} COLLATE NOCASE`);
  }
  return conditions;
}

function integerOrNull(value: string | null): number | null {
  if (value === null || value.trim() === '') return null;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * One Track row → the values the owner sees. `overrides` maps field → value for
 * this track only; missing entries fall back to the file's own tags.
 */
export function resolveTrack(row: TrackRow, overrides: Map<string, string> = new Map()): Track {
  const value = (field: string): string | null => overrides.get(field) ?? null;
  const artist = value('artist') ?? row.tagArtist;
  const album = value('album') ?? row.tagAlbum;
  const albumArtist = value('albumArtist') ?? row.tagAlbumArtist;
  const genre = value('genre') ?? row.tagGenre;
  const composer = value('composer') ?? row.tagComposer;

  return {
    id: row.id,
    path: row.path,
    name: row.name,
    format: row.format,
    durationMs: row.durationMs,
    size: row.size,
    bitrateKbps: row.bitrateKbps,
    sampleRate: row.sampleRate,
    title: value('title') ?? row.tagTitle ?? titleFromFileName(row.name),
    artist,
    album,
    albumArtist,
    trackNo: integerOrNull(value('trackNo') ?? row.tagTrackNo),
    discNo: integerOrNull(value('discNo') ?? row.tagDiscNo),
    year: integerOrNull(value('year') ?? row.tagYear),
    genre,
    composer,
    playCount: row.playCount,
    lastPlayedAt: row.lastPlayedAt,
    addedAt: row.addedAt,
    modifiedAt: row.modifiedAt,
  };
}

/** One track with its effective display values, or null when it no longer exists. */
export function getTrack(db: Db, trackId: number): Track | null {
  const row = db.select().from(tracks).where(eq(tracks.id, trackId)).get();
  if (!row) return null;
  const overrides = db.select().from(trackFields).where(eq(trackFields.trackId, trackId)).all();
  return resolveTrack(row, new Map(overrides.map((entry) => [entry.field, entry.value])));
}

/** Resolves a batch of rows with one extra query for their overrides. */
export function effectiveTracks(db: Db, rows: TrackRow[]): Track[] {
  if (rows.length === 0) return [];
  const overrideRows = db
    .select()
    .from(trackFields)
    .where(
      inArray(
        trackFields.trackId,
        rows.map((row) => row.id),
      ),
    )
    .all();
  const byTrack = new Map<number, Map<string, string>>();
  for (const override of overrideRows) {
    const fields = byTrack.get(override.trackId) ?? new Map<string, string>();
    fields.set(override.field, override.value);
    byTrack.set(override.trackId, fields);
  }
  return rows.map((row) => resolveTrack(row, byTrack.get(row.id)));
}

/**
 * Re-derives a track's search haystack from its effective values. US7 calls
 * this after an accepted edit/lookup so search keeps matching what is shown;
 * the indexer writes the same shape when it first reads a file.
 */
export function refreshTrackSearchText(db: Db, trackId: number): void {
  const row = db.select().from(tracks).where(eq(tracks.id, trackId)).get();
  if (!row) return;
  const overrideRows = db.select().from(trackFields).where(eq(trackFields.trackId, trackId)).all();
  const track = resolveTrack(row, new Map(overrideRows.map((entry) => [entry.field, entry.value])));
  const folder = row.path.slice(0, Math.max(0, row.path.length - row.name.length - 1));
  const haystack = [
    track.title,
    track.artist,
    track.album,
    track.albumArtist,
    track.genre,
    track.year === null ? null : String(track.year),
    track.composer,
    row.name,
    titleFromFileName(row.name),
    folder,
  ];
  db.update(tracks)
    .set({ searchText: normalizeForSearch(haystack.filter((part) => Boolean(part)).join(' ')) })
    .where(eq(tracks.id, trackId))
    .run();
}

export function listTracks(db: Db, query: TrackListQuery): Paginated<Track> {
  const conditions = filterConditions(query);
  if (query.q !== undefined && query.q !== '') conditions.push(searchCondition(query.q));
  const where = conditions.length === 0 ? undefined : and(...conditions);

  const total = db.select({ count: sql<number>`count(*)` }).from(tracks).where(where).get()?.count ?? 0;
  const offset = (query.page - 1) * query.pageSize;
  const rows = db
    .select()
    .from(tracks)
    .where(where)
    .orderBy(...orderByFor(query.sortBy, query.sortDir))
    .limit(query.pageSize)
    .offset(offset)
    .all();

  return {
    data: effectiveTracks(db, rows),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

/** Global as-you-type search (FR-052): the total before the result limit. */
export function searchTracks(db: Db, query: SearchQuery): SearchResult {
  if (query.q.trim() === '') return { data: [], total: 0 };
  const where = searchCondition(query.q);

  const total = db.select({ count: sql<number>`count(*)` }).from(tracks).where(where).get()?.count ?? 0;
  const rows = db
    .select()
    .from(tracks)
    .where(where)
    .orderBy(sql`${titleExpression} COLLATE NOCASE ASC`, asc(tracks.id))
    .limit(query.limit)
    .all();

  return { data: effectiveTracks(db, rows), total };
}
