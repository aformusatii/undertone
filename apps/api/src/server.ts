import path from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { openDatabase } from './db/client.ts';
import { runMigrations } from './db/migrate.ts';
import { env, isProduction, REPO_ROOT } from './env.ts';
import { ensureSettingsRow } from './features/settings/settings.repository.ts';
import { createLibraryIndex } from './index/rescan.ts';
import { createLibraryWatcher } from './index/watcher.ts';
import { logServerError } from './lib/errors.ts';
import { createAutoLookup } from './metadata/auto-lookup.ts';

const { db, sqlite } = openDatabase(env.DATABASE_PATH);

// Migrating on every start is safe (already-applied migrations are skipped)
// and means a fresh Docker volume or clone never runs against an old schema.
runMigrations(db);

// Settings are a single row holding `musicDir` (read-only, from MUSIC_DIR).
ensureSettingsRow(db, env.MUSIC_DIR);

const libraryIndex = createLibraryIndex({ db, musicDir: env.MUSIC_DIR });
const metadataDeps = {
  ...(env.MUSICBRAINZ_BASE_URL === undefined ? {} : { musicBrainzBaseUrl: env.MUSICBRAINZ_BASE_URL }),
  ...(env.RADIO_BROWSER_BASE_URL === undefined ? {} : { radioBrowserBaseUrl: env.RADIO_BROWSER_BASE_URL }),
};
const autoLookup = createAutoLookup(metadataDeps);
const watcher = createLibraryWatcher({
  db,
  musicDir: env.MUSIC_DIR,
  onIndexed: (trackId) => {
    void autoLookup(db, env.MUSIC_DIR, trackId).catch(() => {
      // Automatic lookup is best-effort and must never disturb indexing.
    });
  },
  onError: (error) => logServerError('watcher', error),
});

// Index what is already there, then keep up with external changes. The initial
// scan runs in the background so the API is reachable immediately; the library
// fills in as it progresses (size is reported by /api/settings/rescan/status).
void libraryIndex.runScan().catch((error) => logServerError('rescan', error));
libraryIndex.startPeriodic();

const app = createApp({
  db,
  musicDir: env.MUSIC_DIR,
  libraryIndex,
  suppressWatcher: watcher.suppress,
  enableCors: !isProduction,
  logRequests: env.NODE_ENV !== 'test',
  webDistDir: isProduction ? path.join(REPO_ROOT, 'apps/web/dist') : undefined,
  ...metadataDeps,
});

const server = serve({ fetch: app.fetch, port: env.PORT, hostname: env.HOST }, (info) => {
  console.log(
    `API listening on http://${env.HOST}:${info.port} (${env.NODE_ENV}, db: ${env.DATABASE_PATH}, music: ${env.MUSIC_DIR})`,
  );
});

// Graceful shutdown: `docker stop` sends SIGTERM, Ctrl+C sends SIGINT.
// Stop accepting connections, let in-flight requests finish, stop the folder
// watcher and periodic scan, then close the database so the WAL is checkpointed.
let shuttingDown = false;
async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down...`);

  // If something hangs, do not keep the container alive forever.
  const forceExit = setTimeout(() => {
    console.error('Shutdown timed out, forcing exit.');
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  libraryIndex.stopPeriodic();
  await watcher.close().catch((error) => logServerError('watcher', error));

  server.close((error) => {
    sqlite.close();
    if (error) {
      console.error(error);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.once('SIGTERM', () => void shutdown('SIGTERM'));
process.once('SIGINT', () => void shutdown('SIGINT'));
