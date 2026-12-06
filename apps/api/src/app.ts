import { sql } from 'drizzle-orm';
import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { logger } from 'hono/logger';
import { secureHeaders } from 'hono/secure-headers';
import type { Db } from './db/client.ts';
import { env } from './env.ts';
import { createFilesRoutes } from './features/files/files.routes.ts';
import { createHistoryRoutes } from './features/history/history.routes.ts';
import { createPlaylistRoutes } from './features/playlists/playlists.routes.ts';
import { createRadioRoutes } from './features/radio/radio.routes.ts';
import { getLibraryStats } from './features/settings/settings.repository.ts';
import { createSettingsRoutes } from './features/settings/settings.routes.ts';
import { createSearchRoutes, createTracksRoutes } from './features/tracks/tracks.routes.ts';
import { createLibraryIndex, type LibraryIndex } from './index/rescan.ts';
import { AppError, logServerError } from './lib/errors.ts';
import { createAutoLookup } from './metadata/auto-lookup.ts';
import { registerWebApp } from './static.ts';
import { createStreamRoutes } from './streaming/stream.routes.ts';

export type AppOptions = {
  db: Db;
  /** Absolute music folder. Defaults to MUSIC_DIR from the environment. */
  musicDir?: string;
  /** Shared rescan orchestrator. A private one is created when omitted (tests). */
  libraryIndex?: LibraryIndex;
  /** Runs a file operation with folder-watcher events suppressed (server). */
  suppressWatcher?: <T>(operation: () => Promise<T>) => Promise<T>;
  /** Enables CORS for the Vite dev server origin. Never on in production. */
  enableCors?: boolean;
  /** Logs one line per request. Off in tests to keep the output readable. */
  logRequests?: boolean;
  /** Absolute path of apps/web/dist. When set, the SPA is served too. */
  webDistDir?: string;
  /** Upload ceiling per file. Defaults to 4 GiB (FR-032); tests shrink it. */
  maxUploadBytes?: number;
  /** Injected HTTP client for metadata providers (tests mock external services). */
  fetchImpl?: typeof fetch;
  /** MusicBrainz base URL (defaults to the public service). */
  musicBrainzBaseUrl?: string;
  /** Radio Browser base URL (defaults to the public directory). */
  radioBrowserBaseUrl?: string;
  /** Station connect deadline for the relay (tests shorten it). */
  radioRelayConnectTimeoutMs?: number;
};

const MAX_BODY_BYTES = 100 * 1024;

/** Streaming and uploads never count against the 100 KiB JSON body limit. */
function isLargeBodyRoute(path: string): boolean {
  return (
    path.startsWith('/api/stream/') ||
    path === '/api/files/upload' ||
    (path.startsWith('/api/radio/stations/') && path.endsWith('/stream'))
  );
}

/**
 * Builds the Hono app without starting a server, so tests can call
 * `app.request(...)` against an in-memory database.
 */
export function createApp({
  db,
  musicDir = env.MUSIC_DIR,
  libraryIndex,
  suppressWatcher,
  enableCors = false,
  logRequests = false,
  webDistDir,
  maxUploadBytes,
  fetchImpl,
  musicBrainzBaseUrl,
  radioBrowserBaseUrl,
  radioRelayConnectTimeoutMs,
}: AppOptions) {
  const app = new Hono();
  const index = libraryIndex ?? createLibraryIndex({ db, musicDir });
  const metadataDeps = {
    ...(fetchImpl === undefined ? {} : { fetchImpl }),
    ...(musicBrainzBaseUrl === undefined ? {} : { musicBrainzBaseUrl }),
  };
  // Automatic lookup runs after a file lands through upload; the watcher is
  // wired the same way in server.ts. It never calls AI.
  const autoLookup = createAutoLookup(metadataDeps);

  if (logRequests) app.use('*', logger());

  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        // Radix positions popovers with inline `style` attributes.
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        // Audio is streamed from this origin; media never comes from anywhere else.
        mediaSrc: ["'self'"],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        manifestSrc: ["'self'"],
        workerSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
      },
    }),
  );

  // Dev only: the browser talks to Vite (:5173), which proxies /api, so CORS
  // is not strictly needed. It is enabled for tools that call :3000 directly.
  if (enableCors) {
    app.use('/api/*', cors({ origin: ['http://localhost:5173', 'http://127.0.0.1:5173'] }));
  }

  const jsonBodyLimit = bodyLimit({
    maxSize: MAX_BODY_BYTES,
    onError: () => {
      throw new AppError(413, 'PAYLOAD_TOO_LARGE', `Request body must be at most ${MAX_BODY_BYTES} bytes.`);
    },
  });
  app.use('/api/*', async (c, next) => {
    if (isLargeBodyRoute(c.req.path)) return next();
    return jsonBodyLimit(c, next);
  });

  app.get('/api/health', (c) => {
    // A trivial query proves the database file is open and readable.
    db.run(sql`select 1`);
    return c.json({ status: 'ok' });
  });

  app.route('/api/files', createFilesRoutes(db, musicDir, suppressWatcher, { maxUploadBytes, autoLookup }));
  app.route('/api/playlists', createPlaylistRoutes(db, musicDir));
  app.route('/api/history', createHistoryRoutes(db));
  app.route(
    '/api/radio',
    createRadioRoutes(db, {
      ...(fetchImpl === undefined ? {} : { fetchImpl }),
      ...(radioBrowserBaseUrl === undefined ? {} : { radioBrowserBaseUrl }),
      ...(radioRelayConnectTimeoutMs === undefined
        ? {}
        : { relayConnectTimeoutMs: radioRelayConnectTimeoutMs }),
    }),
  );
  app.route('/api/stream', createStreamRoutes(db, musicDir));
  app.route('/api/tracks', createTracksRoutes(db, metadataDeps));
  app.route('/api/search', createSearchRoutes(db));
  app.route('/api/settings', createSettingsRoutes(db, index, metadataDeps));
  app.get('/api/library/stats', (c) => c.json(getLibraryStats(db, index.status().lastScanAt)));

  // Unknown API paths get a JSON 404 here, so they never fall through to the
  // SPA fallback below and come back as index.html.
  app.all('/api/*', () => {
    throw new AppError(404, 'NOT_FOUND', 'This API endpoint does not exist.');
  });

  if (webDistDir) registerWebApp(app, webDistDir);

  app.notFound((c) => c.json(new AppError(404, 'NOT_FOUND', 'Not found.').toBody(), 404));

  app.onError((error, c) => {
    if (error instanceof AppError) {
      return c.json(error.toBody(), error.status);
    }
    // Hono and its middleware throw HTTPException, e.g. 400 for malformed JSON.
    if (error instanceof HTTPException && error.status < 500) {
      const code = error.status === 404 ? 'NOT_FOUND' : 'VALIDATION_ERROR';
      return c.json(new AppError(error.status, code, error.message || 'Bad request.').toBody(), error.status);
    }
    // Anything else is a bug. Log the details (with credentials redacted), but
    // never send them to clients.
    logServerError(null, error);
    return c.json(new AppError(500, 'INTERNAL_ERROR', 'Something went wrong on the server.').toBody(), 500);
  });

  return app;
}
