import { defineConfig } from '@playwright/test';
import { SCREENSHOTS_DB, SCREENSHOTS_MOCK_PORT, SCREENSHOTS_MUSIC_DIR, SCREENSHOTS_PORT } from './paths.ts';

const ENV = [
  `DATABASE_PATH=${SCREENSHOTS_DB}`,
  `PORT=${SCREENSHOTS_PORT}`,
  `MUSIC_DIR="${SCREENSHOTS_MUSIC_DIR}"`,
  `MUSICBRAINZ_BASE_URL=http://127.0.0.1:${SCREENSHOTS_MOCK_PORT}/ws/2`,
  `RADIO_BROWSER_BASE_URL=http://127.0.0.1:${SCREENSHOTS_MOCK_PORT}`,
].join(' ');

/**
 * Opt-in screenshot run. Separate from `npm run test:e2e`:
 * own port, own database, own throwaway music folder, one worker and a serial
 * capture order. The production build is used, the same server Docker ships.
 */
export default defineConfig({
  testDir: '.',
  testMatch: /screenshots\.spec\.ts/,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  outputDir: '../../test-results/screenshots',
  reporter: [['list']],
  use: {
    baseURL: `http://localhost:${SCREENSHOTS_PORT}`,
    viewport: { width: 1440, height: 900 },
    serviceWorkers: 'block',
    trace: 'off',
  },
  webServer: {
    // Fresh demo library and database every run. Encoding 53 short tracks with
    // ffmpeg takes about a minute; the build and server follow it.
    command: `rm -f ${SCREENSHOTS_DB} ${SCREENSHOTS_DB}-wal ${SCREENSHOTS_DB}-shm && node e2e/screenshots/seed-library.ts && npm run build && ${ENV} NODE_ENV=production node apps/api/src/server.ts`,
    cwd: '../..',
    url: `http://localhost:${SCREENSHOTS_PORT}/api/health`,
    reuseExistingServer: false,
    timeout: 300_000,
    stdout: 'ignore',
    stderr: 'pipe',
  },
});
