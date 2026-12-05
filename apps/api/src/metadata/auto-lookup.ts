import type { MetadataField } from '@app/shared';
import type { Db } from '../db/client.ts';
import { getSettingsRow, listProviderRows } from '../features/settings/settings.repository.ts';
import {
  effectiveFieldValue,
  fillEmptyFields,
  getTrackRow,
  missingTitleOrArtist,
  overridesFor,
} from '../features/tracks/track-fields.repository.ts';
import type { AutoLookupHook } from '../index/index-file.ts';
import { createMusicBrainzProvider, DEFAULT_MUSICBRAINZ_BASE_URL } from './musicbrainz.ts';
import { type FieldProposalValue, mergeProviderFields, orderedProviders } from './provider.ts';

/**
 * Automatic lookup after indexing (FR-074, Principle V).
 *
 * It runs only when Settings has `autoLookupEnabled`, only for a track whose
 * file has no title or artist tag, only over the enabled *metadata* providers
 * in their configured order, and only fills fields that are otherwise empty.
 * Values are stored with `source = auto`, so "Reset to file tags" reverts them.
 *
 * The AI client is deliberately absent here: AI is on-demand only and must
 * never be called automatically.
 */

export type AutoLookupDeps = {
  fetchImpl?: typeof fetch;
  musicBrainzBaseUrl?: string;
};

export async function autoLookupTrack(db: Db, trackId: number, deps: AutoLookupDeps = {}): Promise<void> {
  const row = getTrackRow(db, trackId);
  if (!row) return;

  const settings = getSettingsRow(db);
  if (!settings.autoLookupEnabled) return;
  if (!missingTitleOrArtist(row)) return;

  const providers = orderedProviders(
    [
      createMusicBrainzProvider({
        ...(deps.fetchImpl === undefined ? {} : { fetchImpl: deps.fetchImpl }),
        baseUrl: deps.musicBrainzBaseUrl ?? DEFAULT_MUSICBRAINZ_BASE_URL,
      }),
    ],
    listProviderRows(db),
  );
  if (providers.length === 0) return;

  const overrides = overridesFor(db, trackId);
  const value = (field: MetadataField) => effectiveFieldValue(row, field, overrides).value;
  const input = {
    title: value('title'),
    artist: value('artist') || null,
    album: value('album') || null,
    fileName: row.name,
    durationMs: row.durationMs,
  };

  const groups: FieldProposalValue[][] = [];
  for (const provider of providers) {
    try {
      groups.push(await provider.lookup(input));
    } catch {
      // Automatic lookup is best-effort: a provider outage must never affect
      // indexing or playback, and it changes nothing.
    }
  }

  fillEmptyFields(db, trackId, mergeProviderFields(groups));
}

/** The hook indexUploadedFile / the folder watcher call after a new track lands. */
export function createAutoLookup(deps: AutoLookupDeps = {}): AutoLookupHook {
  return (db, _musicDir, trackId) => autoLookupTrack(db, trackId, deps);
}
