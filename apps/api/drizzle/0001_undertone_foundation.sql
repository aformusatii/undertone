CREATE TABLE `metadata_provider_configs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`provider_id` text NOT NULL,
	`enabled` integer DEFAULT true NOT NULL,
	`order` integer DEFAULT 0 NOT NULL,
	`credentials` text,
	CONSTRAINT "metadata_provider_order_check" CHECK("metadata_provider_configs"."order" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `metadata_provider_configs_provider_id_unique` ON `metadata_provider_configs` (`provider_id`);--> statement-breakpoint
CREATE TABLE `play_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`track_id` integer,
	`station_id` integer,
	`device_name` text NOT NULL,
	`started_at` text NOT NULL,
	`duration_seconds` integer,
	CONSTRAINT "play_events_one_reference_check" CHECK(("play_events"."track_id" IS NULL) <> ("play_events"."station_id" IS NULL))
);
--> statement-breakpoint
CREATE INDEX `play_events_started_at_idx` ON `play_events` (`started_at`);--> statement-breakpoint
CREATE TABLE `playlist_entries` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`playlist_id` integer NOT NULL,
	`track_id` integer NOT NULL,
	`position` integer NOT NULL,
	`unavailable` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`playlist_id`) REFERENCES `playlists`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "playlist_entries_position_check" CHECK("playlist_entries"."position" >= 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `playlist_entries_playlist_position_unique` ON `playlist_entries` (`playlist_id`,`position`);--> statement-breakpoint
CREATE TABLE `playlists` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`created_at` text NOT NULL,
	`updated_at` text NOT NULL,
	CONSTRAINT "playlists_name_not_empty_check" CHECK(length(trim("playlists"."name")) > 0)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `playlists_name_unique` ON `playlists` (`name`);--> statement-breakpoint
CREATE TABLE `radio_stations` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`name` text NOT NULL,
	`url` text NOT NULL,
	`note` text,
	`genre_tags` text,
	`country` text,
	`codec` text,
	`bitrate_kbps` integer,
	`directory_id` text,
	`position` integer DEFAULT 0 NOT NULL,
	`added_at` text NOT NULL,
	CONSTRAINT "radio_stations_name_not_empty_check" CHECK(length(trim("radio_stations"."name")) > 0),
	CONSTRAINT "radio_stations_url_check" CHECK(("radio_stations"."url" LIKE 'http://%' OR "radio_stations"."url" LIKE 'https://%')),
	CONSTRAINT "radio_stations_position_check" CHECK("radio_stations"."position" >= 0)
);
--> statement-breakpoint
CREATE TABLE `settings` (
	`id` integer PRIMARY KEY NOT NULL,
	`auto_lookup_enabled` integer DEFAULT true NOT NULL,
	`history_enabled` integer DEFAULT true NOT NULL,
	`theme_preset` text DEFAULT 'blue' NOT NULL,
	`accent` text,
	`neutral_tone` text,
	`ai_base_url` text,
	`ai_model` text,
	`ai_api_key` text,
	`music_dir` text NOT NULL,
	CONSTRAINT "settings_single_row_check" CHECK("settings"."id" = 1),
	CONSTRAINT "settings_theme_preset_check" CHECK("settings"."theme_preset" IN ('graphite', 'blue', 'green', 'amber', 'rose')),
	CONSTRAINT "settings_neutral_tone_check" CHECK("settings"."neutral_tone" IS NULL OR "settings"."neutral_tone" IN ('cool', 'neutral', 'warm')),
	CONSTRAINT "settings_accent_check" CHECK("settings"."accent" IS NULL OR "settings"."accent" GLOB '#[0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F][0-9a-fA-F]')
);
--> statement-breakpoint
CREATE TABLE `track_fields` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`track_id` integer NOT NULL,
	`field` text NOT NULL,
	`value` text NOT NULL,
	`source` text NOT NULL,
	FOREIGN KEY (`track_id`) REFERENCES `tracks`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "track_fields_field_check" CHECK("track_fields"."field" IN ('title', 'artist', 'album', 'albumArtist', 'trackNo', 'discNo', 'year', 'genre', 'composer', 'comment')),
	CONSTRAINT "track_fields_source_check" CHECK("track_fields"."source" IN ('manual', 'lookup', 'ai', 'auto'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX `track_fields_track_field_unique` ON `track_fields` (`track_id`,`field`);--> statement-breakpoint
CREATE TABLE `tracks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`path` text NOT NULL,
	`name` text NOT NULL,
	`content_hash` text NOT NULL,
	`size` integer NOT NULL,
	`mtime_ms` integer NOT NULL,
	`format` text NOT NULL,
	`duration_ms` integer NOT NULL,
	`bitrate_kbps` integer,
	`sample_rate` integer,
	`tag_title` text,
	`tag_artist` text,
	`tag_album` text,
	`tag_album_artist` text,
	`tag_track_no` text,
	`tag_disc_no` text,
	`tag_year` text,
	`tag_genre` text,
	`tag_composer` text,
	`tag_comment` text,
	`search_text` text DEFAULT '' NOT NULL,
	`added_at` text NOT NULL,
	`modified_at` text NOT NULL,
	`play_count` integer DEFAULT 0 NOT NULL,
	`last_played_at` text,
	CONSTRAINT "tracks_path_not_empty_check" CHECK(length("tracks"."path") > 0),
	CONSTRAINT "tracks_path_safe_check" CHECK(instr("tracks"."path", char(0)) = 0
        AND substr("tracks"."path", 1, 1) <> '/'
        AND "tracks"."path" <> '..'
        AND "tracks"."path" NOT LIKE '../%'
        AND "tracks"."path" NOT LIKE '%/../%'
        AND "tracks"."path" NOT LIKE '%/..')
);
--> statement-breakpoint
CREATE UNIQUE INDEX `tracks_path_unique` ON `tracks` (`path`);--> statement-breakpoint
CREATE INDEX `tracks_content_hash_idx` ON `tracks` (`content_hash`);--> statement-breakpoint
CREATE INDEX `tracks_search_text_idx` ON `tracks` (`search_text`);