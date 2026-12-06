import type { RadioStation } from '@app/shared';
import { asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { type RadioStationRow, radioStations } from '../../db/schema.ts';

/**
 * Internet radio stations (US8, FR-080–082). Stations live only in their own
 * table: they are an ordered list with no folders, and nothing here writes,
 * renames or deletes a file or ever creates a Track.
 */

export class RadioStationNotFoundError extends Error {
  constructor(stationId: number) {
    super(`Station ${stationId} was not found.`);
    this.name = 'RadioStationNotFoundError';
  }
}

export class RadioOrderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'RadioOrderError';
  }
}

export type StationInput = {
  name: string;
  url: string;
  note?: string | null | undefined;
  directoryId?: string | null | undefined;
  country?: string | null | undefined;
  genreTags?: string[] | undefined;
  codec?: string | null | undefined;
  bitrateKbps?: number | null | undefined;
};

export type StationPatch = {
  name?: string | undefined;
  url?: string | undefined;
  note?: string | null | undefined;
};

function toStation(row: RadioStationRow): RadioStation {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    directoryId: row.directoryId,
    note: row.note,
    genreTags:
      row.genreTags === null
        ? []
        : row.genreTags
            .split(',')
            .map((tag) => tag.trim())
            .filter((tag) => tag !== ''),
    country: row.country,
    codec: row.codec,
    bitrateKbps: row.bitrateKbps,
    position: row.position,
    addedAt: row.addedAt,
  };
}

function nextPosition(db: Db): number {
  const row = db
    .select({ max: sql<number | null>`max(${radioStations.position})` })
    .from(radioStations)
    .get();
  return (row?.max ?? -1) + 1;
}

export function listStations(db: Db): RadioStation[] {
  return db
    .select()
    .from(radioStations)
    .orderBy(asc(radioStations.position), asc(radioStations.id))
    .all()
    .map(toStation);
}

export function findStation(db: Db, stationId: number): RadioStation | null {
  const row = db.select().from(radioStations).where(eq(radioStations.id, stationId)).get();
  return row ? toStation(row) : null;
}

export function getStation(db: Db, stationId: number): RadioStation {
  const station = findStation(db, stationId);
  if (!station) throw new RadioStationNotFoundError(stationId);
  return station;
}

export function createStation(db: Db, input: StationInput): RadioStation {
  const row = db
    .insert(radioStations)
    .values({
      name: input.name,
      url: input.url,
      note: input.note ?? null,
      directoryId: input.directoryId ?? null,
      country: input.country ?? null,
      genreTags:
        input.genreTags === undefined || input.genreTags.length === 0 ? null : input.genreTags.join(', '),
      codec: input.codec ?? null,
      bitrateKbps: input.bitrateKbps ?? null,
      position: nextPosition(db),
      addedAt: new Date().toISOString(),
    })
    .returning()
    .get();
  return toStation(row);
}

export function updateStation(db: Db, stationId: number, patch: StationPatch): RadioStation {
  getStation(db, stationId);
  const values: Partial<RadioStationRow> = {};
  if (patch.name !== undefined) values.name = patch.name;
  if (patch.url !== undefined) values.url = patch.url;
  if (patch.note !== undefined) values.note = patch.note;
  if (Object.keys(values).length > 0) {
    db.update(radioStations).set(values).where(eq(radioStations.id, stationId)).run();
  }
  return getStation(db, stationId);
}

export function deleteStation(db: Db, stationId: number): void {
  getStation(db, stationId);
  db.transaction((tx) => {
    tx.delete(radioStations).where(eq(radioStations.id, stationId)).run();
    // Keep positions contiguous so a later reorder and the list order agree.
    const remaining = tx
      .select()
      .from(radioStations)
      .orderBy(asc(radioStations.position), asc(radioStations.id))
      .all();
    remaining.forEach((row, index) => {
      if (row.position === index) return;
      tx.update(radioStations).set({ position: index }).where(eq(radioStations.id, row.id)).run();
    });
  });
}

/** Sets positions from the exact set of station ids (US8#1 drag reorder). */
export function reorderStations(db: Db, stationIds: number[]): void {
  const existing = db.select({ id: radioStations.id }).from(radioStations).all();
  const existingIds = new Set(existing.map((row) => row.id));
  const requested = new Set(stationIds);

  if (requested.size !== stationIds.length) {
    throw new RadioOrderError('Each station may appear only once in a reorder.');
  }
  if (stationIds.length !== existingIds.size) {
    throw new RadioOrderError('The reorder must include every station exactly once.');
  }
  if (stationIds.some((id) => !existingIds.has(id))) {
    throw new RadioOrderError('The reorder contains a station that no longer exists.');
  }

  db.transaction((tx) => {
    stationIds.forEach((stationId, index) => {
      tx.update(radioStations).set({ position: index }).where(eq(radioStations.id, stationId)).run();
    });
  });
}
