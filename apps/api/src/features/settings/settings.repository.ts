import type { LibraryStats, ProviderConfig, Settings, SettingsPatch } from '@app/shared';
import { asc, eq, sql } from 'drizzle-orm';
import type { Db } from '../../db/client.ts';
import {
  type MetadataProviderConfigRow,
  metadataProviderConfigs,
  type SettingsRow,
  settings,
  tracks,
} from '../../db/schema.ts';
import { AppError } from '../../lib/errors.ts';

/**
 * Single-row Settings (id = 1). `musicDir` is set at deployment from MUSIC_DIR
 * and is read-only through the API (FR-100). Secrets are stored here but are
 * only ever returned masked: `hasApiKey`/`hasSecret` + the last 4 characters
 * (FR-101, constitution "Secrets").
 */

export const DEFAULT_PROVIDERS = [{ providerId: 'musicbrainz', enabled: true, order: 0 }] as const;

/** Returns the last four characters without ever exposing a short secret. */
export function maskSecret(value: string | null): { hasSecret: boolean; hint: string | null } {
  if (value === null || value === '') return { hasSecret: false, hint: null };
  return { hasSecret: true, hint: value.length > 4 ? value.slice(-4) : null };
}

function providerView(row: MetadataProviderConfigRow): ProviderConfig {
  const masked = maskSecret(row.credentials);
  return {
    providerId: row.providerId,
    enabled: row.enabled,
    order: row.order,
    hasSecret: masked.hasSecret,
    secretHint: masked.hint,
  };
}

export function toSettingsResponse(row: SettingsRow, providers: MetadataProviderConfigRow[]): Settings {
  const aiMasked = maskSecret(row.aiApiKey);
  return {
    autoLookupEnabled: row.autoLookupEnabled,
    historyEnabled: row.historyEnabled,
    musicDir: row.musicDir,
    theme: {
      preset: row.themePreset,
      accent: row.accent,
      neutralTone: row.neutralTone,
    },
    ai: {
      hasApiKey: aiMasked.hasSecret,
      apiKeyHint: aiMasked.hint,
      baseUrl: row.aiBaseUrl,
      model: row.aiModel,
    },
    providers: providers.map(providerView),
  };
}

/** Creates the single Settings row and the default provider rows if absent. */
export function ensureSettingsRow(db: Db, musicDir: string): SettingsRow {
  db.insert(settings).values({ id: 1, musicDir }).onConflictDoNothing().run();

  for (const provider of DEFAULT_PROVIDERS) {
    db.insert(metadataProviderConfigs).values(provider).onConflictDoNothing().run();
  }

  return getSettingsRow(db);
}

export function getSettingsRow(db: Db): SettingsRow {
  const row = db.select().from(settings).where(eq(settings.id, 1)).get();
  if (!row) {
    throw new AppError(500, 'INTERNAL_ERROR', 'Settings have not been initialised.');
  }
  return row;
}

export function listProviderRows(db: Db): MetadataProviderConfigRow[] {
  return db
    .select()
    .from(metadataProviderConfigs)
    .orderBy(asc(metadataProviderConfigs.order), asc(metadataProviderConfigs.providerId))
    .all();
}

/**
 * Applies a validated patch. Absent keys are left untouched; `null` clears a
 * nullable value (accent, neutralTone, aiApiKey, provider credentials).
 */
export function updateSettings(db: Db, patch: SettingsPatch): SettingsRow {
  db.transaction((tx) => {
    const changes: Partial<typeof settings.$inferInsert> = {};

    if (patch.autoLookupEnabled !== undefined) changes.autoLookupEnabled = patch.autoLookupEnabled;
    if (patch.historyEnabled !== undefined) changes.historyEnabled = patch.historyEnabled;

    if (patch.theme?.preset !== undefined) changes.themePreset = patch.theme.preset;
    if (patch.theme?.accent !== undefined) changes.accent = patch.theme.accent;
    if (patch.theme?.neutralTone !== undefined) changes.neutralTone = patch.theme.neutralTone;

    if (patch.ai?.baseUrl !== undefined) changes.aiBaseUrl = patch.ai.baseUrl;
    if (patch.ai?.model !== undefined) changes.aiModel = patch.ai.model;
    if (patch.ai?.apiKey !== undefined) changes.aiApiKey = patch.ai.apiKey;

    if (Object.keys(changes).length > 0) {
      tx.update(settings).set(changes).where(eq(settings.id, 1)).run();
    }

    for (const provider of patch.providers ?? []) {
      const existing = tx
        .select()
        .from(metadataProviderConfigs)
        .where(eq(metadataProviderConfigs.providerId, provider.providerId))
        .get();

      const values = {
        enabled: provider.enabled ?? existing?.enabled ?? true,
        order: provider.order ?? existing?.order ?? 0,
        credentials:
          provider.credentials === undefined ? (existing?.credentials ?? null) : provider.credentials,
      };

      if (existing) {
        tx.update(metadataProviderConfigs)
          .set(values)
          .where(eq(metadataProviderConfigs.providerId, provider.providerId))
          .run();
      } else {
        tx.insert(metadataProviderConfigs)
          .values({ providerId: provider.providerId, ...values })
          .run();
      }
    }
  });

  return getSettingsRow(db);
}

/** Counts for the Settings page (contract: /library/stats). */
export function getLibraryStats(db: Db, lastScanAt: string | null): LibraryStats {
  const aggregate = db
    .select({
      tracks: sql<number>`count(*)`,
      totalDurationMs: sql<number>`coalesce(sum(${tracks.durationMs}), 0)`,
      totalBytes: sql<number>`coalesce(sum(${tracks.size}), 0)`,
    })
    .from(tracks)
    .get();

  const rows = db.select({ path: tracks.path }).from(tracks).all();
  const folders = new Set<string>();
  for (const row of rows) {
    const slash = row.path.lastIndexOf('/');
    if (slash > 0) folders.add(row.path.slice(0, slash));
  }
  if (rows.length > 0) folders.add('');

  return {
    tracks: aggregate?.tracks ?? 0,
    folders: folders.size,
    totalDurationMs: aggregate?.totalDurationMs ?? 0,
    totalBytes: aggregate?.totalBytes ?? 0,
    lastScanAt,
  };
}
