import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

// MUSIC_DIR is required by the API environment (fail fast at startup). Unit
// tests never index this folder; it only satisfies validation at import time.
const TEST_MUSIC_DIR = fileURLToPath(new URL('./apps/api/src/test-support/fixtures', import.meta.url));

// One `npm test` runs the unit tests of every workspace that has them.
// The web app's UI is covered by Playwright; its pure logic (queue, device
// state, media session) is unit-tested here too.
export default defineConfig({
  test: {
    projects: [
      { test: { name: 'shared', root: './packages/shared', include: ['src/**/*.test.ts'] } },
      {
        test: {
          name: 'api',
          root: './apps/api',
          include: ['src/**/*.test.ts'],
          environment: 'node',
          env: { MUSIC_DIR: TEST_MUSIC_DIR },
        },
      },
      {
        resolve: {
          alias: [
            {
              find: /^@\//,
              replacement: `${fileURLToPath(new URL('./apps/web/src/', import.meta.url))}`,
            },
          ],
        },
        test: {
          name: 'web',
          root: './apps/web',
          include: ['src/**/*.test.{ts,tsx}'],
          environment: 'node',
        },
      },
    ],
  },
});
