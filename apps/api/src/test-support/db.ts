import type { Db } from '../db/client.ts';
import { type DatabaseConnection, openDatabase } from '../db/client.ts';
import { runMigrations } from '../db/migrate.ts';
import { ensureSettingsRow } from '../features/settings/settings.repository.ts';

/**
 * A fresh in-memory SQLite database with the REAL migrations applied, so API
 * tests exercise the same schema and constraints as production (including the
 * CHECK constraints). Mirrors the setup in users.routes.test.ts.
 */
export function createTestDatabase(): DatabaseConnection {
  const connection = openDatabase(':memory:');
  runMigrations(connection.db);
  return connection;
}

/** Creates the single Settings row (id = 1) with a given music folder. */
export function createTestSettings(db: Db, musicDir = '/music'): void {
  ensureSettingsRow(db, musicDir);
}
