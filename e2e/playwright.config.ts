import { defineConfig, devices } from '@playwright/test';
import { E2E_MUSIC_DIR, prepareE2eMusicDir } from './music-fixtures.ts';

const PORT = 3200;

// A fresh, deterministic music folder per run. The guard keeps workers (which
// also load this config) from wiping it while tests are running.
if (process.env.E2E_MUSIC_DIR_PREPARED !== '1') {
  prepareE2eMusicDir();
}

// A separate database, started empty on every run, so e2e tests never touch the
// development data. MUSIC_DIR is the temp folder prepared above; music is never
// stored in ./data. server.ts applies migrations before it listens.
const E2E_ENV = `DATABASE_PATH=./data/e2e.db PORT=${PORT} MUSIC_DIR="${E2E_MUSIC_DIR}" MUSICBRAINZ_BASE_URL=http://127.0.0.1:3299/ws/2 RADIO_BROWSER_BASE_URL=http://127.0.0.1:3298`;

// The opt-in screenshot suite lives in e2e/screenshots and has its own config.
const ignored = [/pwa\.spec/, /screenshots\//];

export default defineConfig({
  testDir: '.',
  // Tests share one database, so they run one at a time.
  fullyParallel: false,
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    // The service worker is tested on purpose in pwa.spec.ts; elsewhere it is
    // blocked so cached files can never hide a real failure.
    serviceWorkers: 'block',
  },
  // The key flows run at all three required widths.
  // The PWA checks do not depend on the width, so they run once (desktop).
  projects: [
    {
      name: 'mobile',
      testIgnore: ignored,
      use: { ...devices['Desktop Chrome'], viewport: { width: 375, height: 812 }, hasTouch: true },
    },
    {
      name: 'tablet',
      testIgnore: ignored,
      use: { ...devices['Desktop Chrome'], viewport: { width: 768, height: 1024 }, hasTouch: true },
    },
    {
      name: 'desktop',
      testIgnore: /screenshots\//,
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 900 } },
    },
  ],
  // Tests run against the PRODUCTION build: the same single-port server,
  // static files and service worker that Docker ships.
  webServer: {
    // Start from an empty database every run, so a kept e2e.db can never carry
    // metadata edits, playlists or history between runs.
    command: `rm -f data/e2e.db data/e2e.db-wal data/e2e.db-shm && npm run build && ${E2E_ENV} NODE_ENV=production node apps/api/src/server.ts`,
    cwd: '..',
    url: `http://localhost:${PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
