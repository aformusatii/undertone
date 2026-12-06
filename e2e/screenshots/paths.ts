import { tmpdir } from 'node:os';
import path from 'node:path';

// The screenshot run is fully separate from the e2e run: its own port, database
// and throwaway music folder. Nothing here touches ./data/app.db or the e2e DB.
export const SCREENSHOTS_PORT = 3201;
export const SCREENSHOTS_MOCK_PORT = 3297;
export const SCREENSHOTS_MUSIC_DIR =
  process.env.SCREENSHOTS_MUSIC_DIR ?? path.join(tmpdir(), 'undertone-screenshot-music');
export const SCREENSHOTS_DB = 'data/screenshots.db';
