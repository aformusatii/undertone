import {
  FIELD_SOURCES,
  METADATA_FIELDS,
  NEUTRAL_TONES,
  THEME_PRESETS,
  USER_ROLES,
  USER_STATUSES,
} from '@app/shared';
import { sql } from 'drizzle-orm';
import { check, index, integer, sqliteTable, text, unique } from 'drizzle-orm/sqlite-core';

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    firstName: text('first_name').notNull(),
    lastName: text('last_name').notNull(),
    // UNIQUE gives us the index for duplicate checks and is the final guard
    // against two concurrent requests registering the same email.
    email: text('email').notNull().unique(),
    role: text('role', { enum: USER_ROLES }).notNull(),
    status: text('status', { enum: USER_STATUSES }).notNull(),
    // ISO-8601 strings sort correctly as text and need no conversion in JSON.
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    // `text({ enum })` only narrows the TypeScript type; these CHECKs make
    // the database itself reject invalid values too.
    check('users_role_check', sql`${table.role} IN ('admin', 'editor', 'viewer')`),
    check('users_status_check', sql`${table.status} IN ('active', 'inactive')`),
  ],
);

export type UserRow = typeof users.$inferSelect;
export type NewUserRow = typeof users.$inferInsert;

// ---------------------------------------------------------------------------
// Undertone domain (data-model.md). The filesystem stays the source of truth:
// these tables hold only identity, metadata overrides, playlists, stations,
// history and settings. Audio files are never stored or modified.
// ---------------------------------------------------------------------------

export const tracks = sqliteTable(
  'tracks',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    // Relative to MUSIC_DIR, POSIX-style. UNIQUE = current location identity.
    path: text('path').notNull().unique(),
    name: text('name').notNull(),
    /** Sampled SHA-256 (first+last 64 KiB + size); recognises external moves. */
    contentHash: text('content_hash').notNull(),
    size: integer('size').notNull(),
    mtimeMs: integer('mtime_ms').notNull(),
    format: text('format').notNull(),
    durationMs: integer('duration_ms').notNull(),
    bitrateKbps: integer('bitrate_kbps'),
    sampleRate: integer('sample_rate'),
    // Raw values read from the file tags. Never written back to the file.
    tagTitle: text('tag_title'),
    tagArtist: text('tag_artist'),
    tagAlbum: text('tag_album'),
    tagAlbumArtist: text('tag_album_artist'),
    tagTrackNo: text('tag_track_no'),
    tagDiscNo: text('tag_disc_no'),
    tagYear: text('tag_year'),
    tagGenre: text('tag_genre'),
    tagComposer: text('tag_composer'),
    tagComment: text('tag_comment'),
    /** Lowercase, accent-stripped haystack for as-you-type search (FR-052). */
    searchText: text('search_text').notNull().default(''),
    addedAt: text('added_at').notNull(),
    modifiedAt: text('modified_at').notNull(),
    playCount: integer('play_count').notNull().default(0),
    lastPlayedAt: text('last_played_at'),
  },
  (table) => [
    check('tracks_path_not_empty_check', sql`length(${table.path}) > 0`),
    check(
      'tracks_path_safe_check',
      sql`instr(${table.path}, char(0)) = 0
        AND substr(${table.path}, 1, 1) <> '/'
        AND ${table.path} <> '..'
        AND ${table.path} NOT LIKE '../%'
        AND ${table.path} NOT LIKE '%/../%'
        AND ${table.path} NOT LIKE '%/..'`,
    ),
    index('tracks_content_hash_idx').on(table.contentHash),
    index('tracks_search_text_idx').on(table.searchText),
  ],
);

export type TrackRow = typeof tracks.$inferSelect;
export type NewTrackRow = typeof tracks.$inferInsert;

export const trackFields = sqliteTable(
  'track_fields',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    trackId: integer('track_id')
      .notNull()
      .references(() => tracks.id, { onDelete: 'cascade' }),
    field: text('field', { enum: METADATA_FIELDS }).notNull(),
    value: text('value').notNull(),
    source: text('source', { enum: FIELD_SOURCES }).notNull(),
  },
  (table) => [
    unique('track_fields_track_field_unique').on(table.trackId, table.field),
    check(
      'track_fields_field_check',
      sql`${table.field} IN ('title', 'artist', 'album', 'albumArtist', 'trackNo', 'discNo', 'year', 'genre', 'composer', 'comment')`,
    ),
    check('track_fields_source_check', sql`${table.source} IN ('manual', 'lookup', 'ai', 'auto')`),
  ],
);

export type TrackFieldRow = typeof trackFields.$inferSelect;
export type NewTrackFieldRow = typeof trackFields.$inferInsert;

export const playlists = sqliteTable(
  'playlists',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull().unique(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [check('playlists_name_not_empty_check', sql`length(trim(${table.name})) > 0`)],
);

export type PlaylistRow = typeof playlists.$inferSelect;
export type NewPlaylistRow = typeof playlists.$inferInsert;

export const playlistEntries = sqliteTable(
  'playlist_entries',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    playlistId: integer('playlist_id')
      .notNull()
      .references(() => playlists.id, { onDelete: 'cascade' }),
    // Deliberately NOT a foreign key: an entry must survive its track row being
    // removed so a returning file can be matched by fingerprint and recovered
    // (data-model.md §4, US6). The application keeps referential integrity.
    trackId: integer('track_id').notNull(),
    position: integer('position').notNull(),
    unavailable: integer('unavailable', { mode: 'boolean' }).notNull().default(false),
    // A deleted file's entry keeps what is needed to recognise the same track
    // if the owner copies it back: its content fingerprint and last path. They
    // are copied from the Track row just before it is removed and cleared when
    // the entry recovers (data-model.md §4).
    recoveryHash: text('recovery_hash'),
    recoveryPath: text('recovery_path'),
  },
  (table) => [
    // One position per playlist; the unique index is also the reorder index.
    unique('playlist_entries_playlist_position_unique').on(table.playlistId, table.position),
    check('playlist_entries_position_check', sql`${table.position} >= 0`),
  ],
);

export type PlaylistEntryRow = typeof playlistEntries.$inferSelect;
export type NewPlaylistEntryRow = typeof playlistEntries.$inferInsert;

export const radioStations = sqliteTable(
  'radio_stations',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    name: text('name').notNull(),
    url: text('url').notNull(),
    note: text('note'),
    /** Comma-separated directory genres; info only. */
    genreTags: text('genre_tags'),
    country: text('country'),
    codec: text('codec'),
    bitrateKbps: integer('bitrate_kbps'),
    /** Radio Browser UUID, kept so a station can be re-synced later. */
    directoryId: text('directory_id'),
    position: integer('position').notNull().default(0),
    addedAt: text('added_at').notNull(),
  },
  (table) => [
    check('radio_stations_name_not_empty_check', sql`length(trim(${table.name})) > 0`),
    check('radio_stations_url_check', sql`(${table.url} LIKE 'http://%' OR ${table.url} LIKE 'https://%')`),
    check('radio_stations_position_check', sql`${table.position} >= 0`),
  ],
);

export type RadioStationRow = typeof radioStations.$inferSelect;
export type NewRadioStationRow = typeof radioStations.$inferInsert;

export const playEvents = sqliteTable(
  'play_events',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    // Plain ids, not FKs: history is immutable and must survive files being
    // deleted and stations being removed.
    trackId: integer('track_id'),
    stationId: integer('station_id'),
    deviceName: text('device_name').notNull(),
    startedAt: text('started_at').notNull(),
    /** Radio session length; null for track plays. */
    durationSeconds: integer('duration_seconds'),
  },
  (table) => [
    // Exactly one reference: a track play OR a radio session.
    check('play_events_one_reference_check', sql`(${table.trackId} IS NULL) <> (${table.stationId} IS NULL)`),
    index('play_events_started_at_idx').on(table.startedAt),
  ],
);

export type PlayEventRow = typeof playEvents.$inferSelect;
export type NewPlayEventRow = typeof playEvents.$inferInsert;

export const settings = sqliteTable(
  'settings',
  {
    // Single row, id = 1.
    id: integer('id').primaryKey(),
    autoLookupEnabled: integer('auto_lookup_enabled', { mode: 'boolean' }).notNull().default(true),
    historyEnabled: integer('history_enabled', { mode: 'boolean' }).notNull().default(true),
    themePreset: text('theme_preset', { enum: THEME_PRESETS }).notNull().default('blue'),
    accent: text('accent'),
    neutralTone: text('neutral_tone', { enum: NEUTRAL_TONES }),
    aiBaseUrl: text('ai_base_url'),
    aiModel: text('ai_model'),
    /** Secret: masked on read, never logged (constitution "Secrets"). */
    aiApiKey: text('ai_api_key'),
    /** Read-only: set at deployment from MUSIC_DIR (FR-100). */
    musicDir: text('music_dir').notNull(),
  },
  (table) => [
    check('settings_single_row_check', sql`${table.id} = 1`),
    check(
      'settings_theme_preset_check',
      sql`${table.themePreset} IN ('graphite', 'blue', 'green', 'amber', 'rose')`,
    ),
    check(
      'settings_neutral_tone_check',
      sql`${table.neutralTone} IS NULL OR ${table.neutralTone} IN ('cool', 'neutral', 'warm')`,
    ),
    check(
      'settings_accent_check',
      sql`${table.accent} IS NULL OR ${table.accent} GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]'`,
    ),
  ],
);

export type SettingsRow = typeof settings.$inferSelect;
export type NewSettingsRow = typeof settings.$inferInsert;

export const metadataProviderConfigs = sqliteTable(
  'metadata_provider_configs',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    providerId: text('provider_id').notNull().unique(),
    enabled: integer('enabled', { mode: 'boolean' }).notNull().default(true),
    order: integer('order').notNull().default(0),
    /** Secret JSON blob (provider credentials); masked on read. */
    credentials: text('credentials'),
  },
  (table) => [check('metadata_provider_order_check', sql`${table.order} >= 0`)],
);

export type MetadataProviderConfigRow = typeof metadataProviderConfigs.$inferSelect;
export type NewMetadataProviderConfigRow = typeof metadataProviderConfigs.$inferInsert;
