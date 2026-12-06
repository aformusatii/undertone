import type {
  ClearHistoryRequest,
  HistoryListQuery,
  Paginated,
  PlayEvent,
  PlayEventCreate,
} from '@app/shared';
import { and, desc, eq, gte, lt, type SQL, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { type PlayEventRow, playEvents, tracks } from '../../db/schema.ts';
import { normalizeForSearch } from '../../index/scanner.ts';
import { findStation } from '../radio/radio.repository.ts';
import { getSettingsRow } from '../settings/settings.repository.ts';
import { getTrack } from '../tracks/tracks.repository.ts';

/**
 * Playback history (US9, FR-090–093). Rows are immutable: a track play is
 * written once the client's threshold has passed, a radio session when the
 * station stops. Clearing is a delete, and the denormalised Track.playCount /
 * Track.lastPlayedAt columns are updated in the same transaction so the
 * library columns can sort without aggregates.
 *
 * History never references a file by path: a track that is later deleted keeps
 * its immutable event (the row has plain ids, not foreign keys).
 */

export class HistoryTargetNotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'HistoryTargetNotFoundError';
  }
}

function toPlayEvent(db: Db, row: PlayEventRow): PlayEvent {
  return {
    id: row.id,
    kind: row.stationId === null ? 'track' : 'radio',
    trackId: row.trackId,
    stationId: row.stationId,
    deviceName: row.deviceName,
    startedAt: row.startedAt,
    durationSeconds: row.durationSeconds,
    track: row.trackId === null ? null : getTrack(db, row.trackId),
    station: row.stationId === null ? null : findStation(db, row.stationId),
  };
}

function rangeConditions(from: string | undefined, to: string | undefined): SQL[] {
  const conditions: SQL[] = [];
  if (from !== undefined) conditions.push(gte(playEvents.startedAt, `${from}T00:00:00.000Z`));
  if (to !== undefined) {
    const end = new Date(`${to}T00:00:00.000Z`);
    end.setUTCDate(end.getUTCDate() + 1);
    conditions.push(lt(playEvents.startedAt, end.toISOString()));
  }
  return conditions;
}

/**
 * Records one event (US9#1–#2). Returns null when recording is switched off in
 * Settings — nothing is written and the play count is untouched. The caller
 * validates the threshold; the server trusts it, like common scrobbling rules.
 */
export function recordPlay(
  db: Db,
  input: PlayEventCreate,
  now: () => Date = () => new Date(),
): PlayEvent | null {
  if (!getSettingsRow(db).historyEnabled) return null;

  if (input.kind === 'track') {
    const track = db
      .select({ id: tracks.id })
      .from(tracks)
      .where(eq(tracks.id, input.trackId ?? -1))
      .get();
    if (!track) throw new HistoryTargetNotFoundError(`Track ${input.trackId} was not found.`);
  } else if (findStation(db, input.stationId ?? -1) === null) {
    throw new HistoryTargetNotFoundError(`Station ${input.stationId} was not found.`);
  }

  const startedAt = input.startedAt ?? now().toISOString();
  const row = db.transaction((tx) => {
    const inserted = tx
      .insert(playEvents)
      .values({
        trackId: input.kind === 'track' ? (input.trackId ?? null) : null,
        stationId: input.kind === 'radio' ? (input.stationId ?? null) : null,
        deviceName: input.deviceName,
        startedAt,
        durationSeconds: input.kind === 'radio' ? (input.durationSeconds ?? null) : null,
      })
      .returning()
      .get();

    if (input.kind === 'track' && input.trackId !== undefined) {
      tx.update(tracks)
        .set({
          playCount: sql`${tracks.playCount} + 1`,
          // Keep the newest play even when an older event is backfilled.
          lastPlayedAt: sql`CASE
            WHEN ${tracks.lastPlayedAt} IS NULL OR ${tracks.lastPlayedAt} < ${startedAt}
            THEN ${startedAt}
            ELSE ${tracks.lastPlayedAt}
          END`,
        })
        .where(eq(tracks.id, input.trackId))
        .run();
    }
    return inserted;
  });

  return toPlayEvent(db, row);
}

/** Newest first, with search (track metadata, file name or station) and filters. */
export function listHistory(db: Db, query: HistoryListQuery): Paginated<PlayEvent> {
  const conditions = rangeConditions(query.from, query.to);

  if (query.device !== undefined && query.device !== '') {
    conditions.push(eq(playEvents.deviceName, query.device));
  }

  if (query.q !== undefined && query.q.trim() !== '') {
    const needle = `%${normalizeForSearch(query.q.trim())}%`;
    conditions.push(sql`(
      EXISTS (
        SELECT 1 FROM tracks AS history_tracks
        WHERE history_tracks.id = ${playEvents.trackId}
          AND history_tracks.search_text LIKE ${needle}
      )
      OR EXISTS (
        SELECT 1 FROM radio_stations AS history_stations
        WHERE history_stations.id = ${playEvents.stationId}
          AND lower(history_stations.name) LIKE ${needle}
      )
    )`);
  }

  const where = conditions.length === 0 ? undefined : and(...conditions);
  const total = db.select({ count: sql<number>`count(*)` }).from(playEvents).where(where).get()?.count ?? 0;
  const offset = (query.page - 1) * query.pageSize;
  const rows = db
    .select()
    .from(playEvents)
    .where(where)
    .orderBy(desc(playEvents.startedAt), desc(playEvents.id))
    .limit(query.pageSize)
    .offset(offset)
    .all();

  return {
    data: rows.map((row) => toPlayEvent(db, row)),
    page: query.page,
    pageSize: query.pageSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / query.pageSize)),
  };
}

/**
 * Clears all history or one date range (FR-093). Play counts and last-played
 * values are recomputed from the events that remain, so the library never
 * claims plays the owner cannot find in History.
 */
export function clearHistory(db: Db, range: ClearHistoryRequest): number {
  const conditions = rangeConditions(range.from, range.to);
  const where = conditions.length === 0 ? undefined : and(...conditions);

  return db.transaction((tx) => {
    const affected = tx
      .selectDistinct({ trackId: playEvents.trackId })
      .from(playEvents)
      .where(where)
      .all()
      .map((row) => row.trackId)
      .filter((trackId): trackId is number => trackId !== null);

    const deleted = tx.delete(playEvents).where(where).returning({ id: playEvents.id }).all().length;

    for (const trackId of affected) {
      const stats = tx
        .select({
          playCount: sql<number>`count(*)`,
          lastPlayedAt: sql<string | null>`max(${playEvents.startedAt})`,
        })
        .from(playEvents)
        .where(eq(playEvents.trackId, trackId))
        .get();
      tx.update(tracks)
        .set({ playCount: stats?.playCount ?? 0, lastPlayedAt: stats?.lastPlayedAt ?? null })
        .where(eq(tracks.id, trackId))
        .run();
    }
    return deleted;
  });
}
