import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { eq } from 'drizzle-orm';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import { Hono } from 'hono';
import { type Db, openDatabase } from '../db/client.ts';
import { tracks } from '../db/schema.ts';
import { listFolder } from '../features/files/files.repository.ts';
import { listTracks, searchTracks } from '../features/tracks/tracks.repository.ts';
import { createStreamRoutes } from '../streaming/stream.routes.ts';

/**
 * Performance validation for the constitution's scale target: 20,000 tracks
 * and a folder of 2,000 entries (SC-001/SC-002/SC-003).
 *
 * Run it with `npm run bench` from the repository root. It uses an in-memory
 * database and a temporary music folder, so it never touches ./data or real
 * audio, and it exits non-zero when a success criterion is missed.
 *
 * The stream measurement is the server's share of SC-001 (time to first byte
 * of a range request). The client-side decode/start is browser work.
 */

const TRACK_COUNT = 20_000;
const BIG_FOLDER_FILES = 2_000;

const budgets = {
  searchMs: 300,
  sortMs: 1_000,
  folderMs: 1_000,
  streamMs: 1_000,
} as const;

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0
    ? ((sorted[middle - 1] ?? 0) + (sorted[middle] ?? 0)) / 2
    : (sorted[middle] ?? 0);
}

async function time<T>(runs: number, operation: () => Promise<T> | T): Promise<number> {
  // One warm-up run first, so first-call preparation never inflates the median.
  await operation();
  const samples: number[] = [];
  for (let index = 0; index < runs; index += 1) {
    const started = performance.now();
    await operation();
    samples.push(performance.now() - started);
  }
  return median(samples);
}

const TITLE_WORDS = ['Rain', 'Night', 'Light', 'Static', 'Harbour', 'Paper', 'Signal', 'Velvet'];
const ARTISTS = ['Aurora', 'Bleu', 'Cobalt', 'Delta', 'Ember', 'Fjord'];
const ALBUMS = ['Quiet Hours', 'Long Way', 'Second Sun', 'Still Water'];

function seedTracks(db: Db): void {
  const base = Date.UTC(2024, 0, 1);
  db.transaction((tx) => {
    for (let index = 0; index < TRACK_COUNT; index += 1) {
      const folder = `Artist ${index % 400}/Album ${index % 40}`;
      const name = `Track ${String(index).padStart(5, '0')} ${TITLE_WORDS[index % TITLE_WORDS.length]}.mp3`;
      const title = `${TITLE_WORDS[index % TITLE_WORDS.length]} ${index}`;
      const artist = ARTISTS[index % ARTISTS.length] as string;
      const album = ALBUMS[index % ALBUMS.length] as string;
      tx.insert(tracks)
        .values({
          path: `${folder}/${name}`,
          name,
          contentHash: `hash-${index}`,
          size: 3_000_000 + index,
          mtimeMs: base + index * 1_000,
          format: 'mp3',
          durationMs: 180_000 + (index % 60) * 1_000,
          bitrateKbps: 320,
          sampleRate: 44_100,
          tagTitle: title,
          tagArtist: artist,
          tagAlbum: album,
          tagAlbumArtist: artist,
          tagGenre: index % 3 === 0 ? 'Jazz' : 'Rock',
          searchText: `${title} ${artist} ${album} ${folder} ${name}`.toLowerCase(),
          addedAt: new Date(base + index * 60_000).toISOString(),
          modifiedAt: new Date(base + index * 60_000).toISOString(),
          playCount: index % 7,
        })
        .run();
    }
  });
}

function seedBigFolder(db: Db, musicDir: string): void {
  const absolute = path.join(musicDir, 'Big');
  mkdirSync(absolute, { recursive: true });
  const rows: { relative: string; title: string }[] = [];
  for (let index = 0; index < BIG_FOLDER_FILES; index += 1) {
    const name = `Big track ${String(index).padStart(4, '0')}.mp3`;
    writeFileSync(path.join(absolute, name), '');
    rows.push({ relative: `Big/${name}`, title: `Big track ${index}` });
  }
  const base = Date.UTC(2024, 1, 1);
  db.transaction((tx) => {
    for (const row of rows) {
      const name = path.posix.basename(row.relative);
      tx.insert(tracks)
        .values({
          path: row.relative,
          name,
          contentHash: `big-${name}`,
          size: 1_000,
          mtimeMs: base,
          format: 'mp3',
          durationMs: 60_000,
          tagTitle: row.title,
          searchText: row.title.toLowerCase(),
          addedAt: new Date(base).toISOString(),
          modifiedAt: new Date(base).toISOString(),
        })
        .run();
    }
  });
}

async function main(): Promise<void> {
  const musicDir = mkdtempSync(path.join(tmpdir(), 'undertone-bench-'));
  const { db, sqlite } = openDatabase(':memory:');
  // The real migrations, like the API tests; env.ts is deliberately not loaded
  // (it requires MUSIC_DIR, which this throwaway database does not need).
  migrate(db, { migrationsFolder: path.join(import.meta.dirname, '../../drizzle') });
  const failures: string[] = [];

  try {
    console.log(`Seeding ${TRACK_COUNT.toLocaleString()} tracks and ${BIG_FOLDER_FILES} folder entries…`);
    seedTracks(db);
    seedBigFolder(db, musicDir);

    // A real file for the stream route; only the path/stat matters there.
    const audio = path.join(musicDir, 'playable.mp3');
    copyFileSync(path.join(import.meta.dirname, 'fixtures/tagged.mp3'), audio);
    db.insert(tracks)
      .values({
        path: 'playable.mp3',
        name: 'playable.mp3',
        contentHash: 'playable',
        size: 0,
        mtimeMs: Date.UTC(2024, 2, 1),
        format: 'mp3',
        durationMs: 10_000,
        searchText: 'playable',
        addedAt: new Date().toISOString(),
        modifiedAt: new Date().toISOString(),
      })
      .run();
    const playableId = db
      .select({ id: tracks.id })
      .from(tracks)
      .where(eq(tracks.path, 'playable.mp3'))
      .get()?.id;

    const stream = new Hono();
    stream.route('/', createStreamRoutes(db, musicDir));

    const results = {
      search: await time(10, () => searchTracks(db, { q: 'rain', limit: 20 })),
      librarySearch: await time(10, () =>
        listTracks(db, { page: 1, pageSize: 50, sortBy: 'title', sortDir: 'asc', q: 'rain' }),
      ),
      sortTitle: await time(5, () =>
        listTracks(db, { page: 1, pageSize: 50, sortBy: 'title', sortDir: 'asc' }),
      ),
      sortArtist: await time(5, () =>
        listTracks(db, { page: 1, pageSize: 50, sortBy: 'artist', sortDir: 'asc' }),
      ),
      sortDateAdded: await time(5, () =>
        listTracks(db, { page: 1, pageSize: 50, sortBy: 'dateAdded', sortDir: 'desc' }),
      ),
      folder: await time(5, () => listFolder(db, musicDir, 'Big')),
      stream: await time(10, async () => {
        if (playableId === undefined) throw new Error('the playable track was not seeded');
        const response = await Promise.resolve(
          stream.request(`/${playableId}`, { headers: { Range: 'bytes=0-65535' } }),
        );
        if (response.status !== 206) throw new Error(`stream answered ${response.status}`);
        await response.arrayBuffer();
      }),
    };

    const rows: [string, number, number][] = [
      ['SC-002 search (API)', results.search, budgets.searchMs],
      ['SC-002 search (library query)', results.librarySearch, budgets.searchMs],
      ['SC-002 sort by title', results.sortTitle, budgets.sortMs],
      ['SC-002 sort by artist', results.sortArtist, budgets.sortMs],
      ['SC-002 sort by date added', results.sortDateAdded, budgets.sortMs],
      ['SC-003 open a 2,000-entry folder', results.folder, budgets.folderMs],
      ['SC-001 stream first byte (server)', results.stream, budgets.streamMs],
    ];

    console.log('');
    console.log('| Measurement | Median | Budget | Result |');
    console.log('|---|---:|---:|---|');
    for (const [label, value, budget] of rows) {
      const pass = value <= budget;
      if (!pass) failures.push(`${label}: ${value.toFixed(1)} ms > ${budget} ms`);
      console.log(`| ${label} | ${value.toFixed(1)} ms | ${budget} ms | ${pass ? 'PASS' : 'FAIL'} |`);
    }
    console.log('');
  } finally {
    sqlite.close();
    rmSync(musicDir, { recursive: true, force: true });
  }

  if (failures.length > 0) {
    console.error(`Performance budgets missed:\n- ${failures.join('\n- ')}`);
    process.exitCode = 1;
  } else {
    console.log('All performance budgets met.');
  }
}

await main();
