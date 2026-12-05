import {
  type FieldSource,
  METADATA_FIELDS,
  type MetadataField,
  type MetadataPatch,
  type Track,
  type TrackFieldView,
  type TrackProperties,
} from '@app/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import { type TrackRow, trackFields, tracks } from '../../db/schema.ts';
import { titleFromFileName } from '../../index/scanner.ts';
import { getTrack, refreshTrackSearchText, resolveTrack } from './tracks.repository.ts';

/**
 * Per-field metadata overrides (`TrackField`, data-model.md §2) and the
 * effective/provenance view the Properties dialog shows.
 *
 * Nothing here writes to an audio file or its tags (FR-070): an override is a
 * row in the app's database. Precedence (FR-051) is manual > accepted
 * lookup/AI > automatic lookup > tag > file name; "Reset to file tags" simply
 * deletes the rows.
 */

/** The raw tag column behind each editable field (title falls back to file name). */
const TAG_COLUMN = {
  title: 'tagTitle',
  artist: 'tagArtist',
  album: 'tagAlbum',
  albumArtist: 'tagAlbumArtist',
  trackNo: 'tagTrackNo',
  discNo: 'tagDiscNo',
  year: 'tagYear',
  genre: 'tagGenre',
  composer: 'tagComposer',
  comment: 'tagComment',
} as const satisfies Record<MetadataField, keyof TrackRow>;

export type OverrideMap = Map<MetadataField, { value: string; source: FieldSource }>;

export function overridesFor(db: Db, trackId: number): OverrideMap {
  const map: OverrideMap = new Map();
  for (const row of db.select().from(trackFields).where(eq(trackFields.trackId, trackId)).all()) {
    map.set(row.field, { value: row.value, source: row.source });
  }
  return map;
}

/** The value the app displays when no override exists (tag, or file name for Title). */
export function tagValue(row: TrackRow, field: MetadataField): string {
  const column = TAG_COLUMN[field];
  const raw = row[column];
  if (field === 'title' && (raw === null || raw === undefined)) return titleFromFileName(row.name);
  return typeof raw === 'string' ? raw : '';
}

export function effectiveFieldValue(
  row: TrackRow,
  field: MetadataField,
  overrides: OverrideMap,
): { value: string; source: FieldSource } {
  const override = overrides.get(field);
  if (override !== undefined) return { value: override.value, source: override.source };
  return { value: tagValue(row, field), source: 'tag' };
}

export function fieldViews(row: TrackRow, overrides: OverrideMap): TrackFieldView[] {
  return METADATA_FIELDS.map((field) => {
    const effective = effectiveFieldValue(row, field, overrides);
    return { field, value: effective.value, source: effective.source };
  });
}

export function getTrackProperties(db: Db, trackId: number): TrackProperties | null {
  const row = getTrackRow(db, trackId);
  if (!row) return null;
  const overrides = overridesFor(db, trackId);
  const resolved = resolveTrack(row, new Map([...overrides].map(([field, entry]) => [field, entry.value])));
  return {
    track: resolved,
    fields: fieldViews(row, overrides),
    file: {
      path: row.path,
      size: row.size,
      format: row.format,
      bitrateKbps: row.bitrateKbps,
      sampleRate: row.sampleRate,
      durationMs: row.durationMs,
      addedAt: row.addedAt,
      modifiedAt: row.modifiedAt,
      playCount: row.playCount,
      lastPlayedAt: row.lastPlayedAt,
    },
  };
}

export function getTrackRow(db: Db, trackId: number): TrackRow | null {
  return db.select().from(tracks).where(eq(tracks.id, trackId)).get() ?? null;
}

export function resolvedTrack(db: Db, trackId: number): Track | null {
  const row = getTrackRow(db, trackId);
  return row ? getTrack(db, trackId) : null;
}

function upsertOverride(
  db: Db,
  trackId: number,
  field: MetadataField,
  value: string,
  source: FieldSource,
): void {
  db.insert(trackFields)
    .values({ trackId, field, value, source })
    .onConflictDoUpdate({
      target: [trackFields.trackId, trackFields.field],
      set: { value, source },
    })
    .run();
}

/**
 * Applies the owner's edits across one or more tracks. Every non-null value
 * becomes a `manual` override; `null` deletes that field's override, which is
 * how "Reset to file tags" clears a field (or all of them).
 */
export function applyMetadataPatch(db: Db, trackIds: number[], patch: MetadataPatch): void {
  const entries: [MetadataField, string | null][] = [];
  for (const field of METADATA_FIELDS) {
    const value = patch[field];
    if (value !== undefined) entries.push([field, value]);
  }
  if (entries.length === 0) return;

  db.transaction((tx) => {
    for (const trackId of trackIds) {
      for (const [field, value] of entries) {
        if (value === null) {
          tx.delete(trackFields)
            .where(and(eq(trackFields.trackId, trackId), eq(trackFields.field, field)))
            .run();
        } else {
          upsertOverride(tx as unknown as Db, trackId, field, value, 'manual');
        }
      }
    }
  });

  for (const trackId of trackIds) refreshTrackSearchText(db, trackId);
}

/** Deletes every override for the given tracks (Reset to file tags). */
export function resetTrackFields(db: Db, trackIds: number[]): void {
  if (trackIds.length === 0) return;
  db.delete(trackFields).where(inArray(trackFields.trackId, trackIds)).run();
  for (const trackId of trackIds) refreshTrackSearchText(db, trackId);
}

/** Stores accepted proposal values with their provenance (`lookup` or `ai`). */
export function storeAcceptedFields(
  db: Db,
  trackId: number,
  fields: { field: MetadataField; value: string }[],
  source: FieldSource,
): void {
  if (fields.length === 0) return;
  db.transaction((tx) => {
    for (const field of fields) {
      upsertOverride(tx as unknown as Db, trackId, field.field, field.value, source);
    }
  });
  refreshTrackSearchText(db, trackId);
}

/**
 * Automatic lookup may only fill fields that have no value at all and no
 * override (FR-074). Title always has the file-name fallback, so in practice
 * this fills artist/album/year/genre and friends, never replacing a tag.
 */
export function fillEmptyFields(
  db: Db,
  trackId: number,
  proposals: { field: MetadataField; value: string }[],
): MetadataField[] {
  const row = getTrackRow(db, trackId);
  if (!row) return [];
  const overrides = overridesFor(db, trackId);
  const filled: MetadataField[] = [];

  for (const proposal of proposals) {
    if (proposal.value.trim() === '') continue;
    if (overrides.has(proposal.field)) continue;
    if (tagValue(row, proposal.field).trim() !== '') continue;
    upsertOverride(db, trackId, proposal.field, proposal.value, 'auto');
    filled.push(proposal.field);
  }

  if (filled.length > 0) refreshTrackSearchText(db, trackId);
  return filled;
}

/** True when the file itself lacks a title or artist tag (the auto-lookup trigger). */
export function missingTitleOrArtist(row: TrackRow): boolean {
  return (row.tagTitle ?? '').trim() === '' || (row.tagArtist ?? '').trim() === '';
}
