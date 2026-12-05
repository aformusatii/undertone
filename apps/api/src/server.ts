import path from 'node:path';
import { serve } from '@hono/node-server';
import { createApp } from './app.ts';
import { openDatabase } from './db/client.ts';
import { runMigrations } from './db/migrate.ts';
import { env, isProduction, REPO_ROOT } from './env.ts';

const { db, sqlite } = openDatabase(env.DATABASE_PATH);

// Migrating on every start is safe (already-applied migrations are skipped)
// and means a fresh Docker volume or clone never runs against an old schema.
runMigrations(db);

const app = createApp({
  db,
  enableCors: !isProduction,
  logRequests: env.NODE_ENV !== 'test',
  webDistDir: isProduction ? path.join(REPO_ROOT, 'apps/web/dist') : undefined,
});

const server = serve({ fetch: app.fetch, port: env.PORT, hostname: env.HOST }, (info) => {
  console.log(`API listening on http://${env.HOST}:${info.port} (${env.NODE_ENV}, db: ${env.DATABASE_PATH})`);
});

// Graceful shutdown: `docker stop` sends SIGTERM, Ctrl+C sends SIGINT.
// Stop accepting connections, let in-flight requests finish, then close the
// database so the WAL is checkpointed into the main file.
let shuttingDown = false;
function shutdown(signal: NodeJS.Signals): void {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down...`);

  // If something hangs, do not keep the container alive forever.
  const forceExit = setTimeout(() => {
    console.error('Shutdown timed out, forcing exit.');
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  server.close((error) => {
    sqlite.close();
    if (error) {
      console.error(error);
      process.exit(1);
    }
    process.exit(0);
  });
}

process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
