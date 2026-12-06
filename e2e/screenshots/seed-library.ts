import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCREENSHOTS_MUSIC_DIR } from './paths.ts';

/**
 * Builds a plausible demo library for the README and site screenshots. All
 * artists, albums and titles are invented. Audio is quiet mono pink noise or
 * sine at realistic bitrates, long enough (2 to 6 minutes) that the player has
 * a real timeline.
 *
 * One ffmpeg process per track. ffmpeg is on PATH (it is a documented
 * prerequisite for this one script, not for the app).
 */

type Track = { title: string; seconds: number };
type Album = { artist: string; album: string; year: number; genre: string; tracks: Track[] };

const ALBUMS: Album[] = [
  {
    artist: 'Dorin Vlas',
    album: 'Night Shift',
    year: 2019,
    genre: 'Electronic',
    tracks: [
      { title: 'Deadline Loop', seconds: 252 },
      { title: 'Elevator Music for a Tuesday', seconds: 228 },
      { title: 'Two Monitors', seconds: 306 },
      { title: 'After the Standup', seconds: 174 },
      { title: 'Quiet Compiler', seconds: 271 },
    ],
  },
  {
    artist: 'Dorin Vlas',
    album: 'Paper Lanterns',
    year: 2021,
    genre: 'Ambient',
    tracks: [
      { title: 'Paper Lanterns', seconds: 336 },
      { title: 'Rain on the Fire Escape', seconds: 362 },
      { title: 'Slow Fan', seconds: 284 },
      { title: 'Lights Off', seconds: 206 },
      { title: 'Last Train Home', seconds: 318 },
    ],
  },
  {
    artist: 'Ilinca Moraru Trio',
    album: 'The Long Way Home',
    year: 2021,
    genre: 'Jazz',
    tracks: [
      { title: 'The Long Way Home', seconds: 252 },
      { title: 'Cedar Street', seconds: 324 },
      { title: 'A Table for Two', seconds: 360 },
      { title: 'Late Checkout', seconds: 238 },
      { title: 'Small Hours', seconds: 287 },
      { title: 'One More Round', seconds: 311 },
    ],
  },
  {
    artist: 'Raluca Petrisor',
    album: 'Folded Maps',
    year: 2018,
    genre: 'Folk',
    tracks: [
      { title: 'Folded Maps', seconds: 224 },
      { title: 'Kitchen Window', seconds: 246 },
      { title: 'The Ferry', seconds: 178 },
      { title: 'Winter Coat', seconds: 273 },
      { title: 'Nothing to Declare', seconds: 201 },
    ],
  },
  {
    artist: 'The Quiet Hours',
    album: 'Rooms Without Clocks',
    year: 2020,
    genre: 'Post-rock',
    tracks: [
      { title: 'Rooms Without Clocks', seconds: 364 },
      { title: 'A Longer Hallway', seconds: 327 },
      { title: 'Static Garden', seconds: 292 },
      { title: 'Four Flights Up', seconds: 344 },
      { title: 'The Building Settles', seconds: 219 },
    ],
  },
  {
    artist: 'Matei Corbeanu',
    album: 'Static Bloom',
    year: 2022,
    genre: 'Electronic',
    tracks: [
      { title: 'Static Bloom', seconds: 232 },
      { title: 'Neon Quiet', seconds: 268 },
      { title: 'Soft Error', seconds: 303 },
      { title: 'Night Bus', seconds: 256 },
      { title: 'Signal Fade', seconds: 215 },
    ],
  },
  {
    artist: 'Sable Meridian',
    album: 'Low Ceiling',
    year: 2017,
    genre: 'Indie',
    tracks: [
      { title: 'Low Ceiling', seconds: 198 },
      { title: 'Second Floor', seconds: 241 },
      { title: 'Paper Cups', seconds: 227 },
      { title: 'Half a Mind', seconds: 265 },
    ],
  },
  {
    artist: 'Nils Akerlund',
    album: 'Harbour Lights',
    year: 2016,
    genre: 'Ambient',
    tracks: [
      { title: 'Harbour Lights', seconds: 312 },
      { title: 'North Pier', seconds: 278 },
      { title: 'Fog Signal', seconds: 360 },
      { title: 'First Light', seconds: 236 },
    ],
  },
  {
    artist: 'Vela Orchard',
    album: 'Slow Weather',
    year: 2023,
    genre: 'Dream pop',
    tracks: [
      { title: 'Slow Weather', seconds: 248 },
      { title: 'Blue Hour', seconds: 222 },
      { title: 'Window Seat', seconds: 295 },
      { title: 'Soft Focus', seconds: 209 },
      { title: 'The Quiet Part', seconds: 321 },
    ],
  },
  {
    artist: 'Ana Serebri',
    album: 'Cedar and Salt',
    year: 2015,
    genre: 'Folk',
    tracks: [
      { title: 'Cedar and Salt', seconds: 216 },
      { title: 'The Orchard', seconds: 254 },
      { title: 'Low Tide', seconds: 167 },
      { title: 'Letters Home', seconds: 292 },
      { title: 'The Long Field', seconds: 238 },
    ],
  },
];

const SINGLES: { artist: string; title: string; seconds: number; genre: string }[] = [
  { artist: 'Dorin Vlas', title: 'Night Shift (Single Edit)', seconds: 192, genre: 'Electronic' },
  { artist: 'Vela Orchard', title: 'Slow Weather (Radio Cut)', seconds: 185, genre: 'Dream pop' },
  { artist: 'Ana Serebri', title: 'Low Tide (Live)', seconds: 242, genre: 'Folk' },
  { artist: 'The Quiet Hours', title: 'Rooms (Edit)', seconds: 221, genre: 'Post-rock' },
];

type Format = {
  extension: string;
  args: string[];
  sampleRate: number;
  /** Pink noise keeps lossy encoders near their target bitrate; FLAC and WAV stay quiet sine so they compress. */
  source: 'sine' | 'noise';
};

// CBR MP3s rotate through the bitrates a normal library has. The lossy formats
// use quiet pink noise so the encoders actually spend the target bitrate; a
// quiet sine would compress to a suspicious 13 to 50 kbps.
const MP3_BITRATES = ['192k', '256k', '320k'] as const;
const MP3: Format = { extension: 'mp3', args: [], sampleRate: 44_100, source: 'noise' };
const M4A: Format = {
  extension: 'm4a',
  args: ['-c:a', 'aac', '-b:a', '256k'],
  sampleRate: 44_100,
  source: 'noise',
};
const FLAC: Format = {
  extension: 'flac',
  args: ['-c:a', 'flac', '-compression_level', '8'],
  sampleRate: 22_050,
  source: 'sine',
};
const OGG: Format = {
  extension: 'ogg',
  args: ['-c:a', 'libvorbis', '-b:a', '192k'],
  sampleRate: 44_100,
  source: 'noise',
};
const OPUS: Format = {
  extension: 'opus',
  args: ['-c:a', 'libopus', '-b:a', '160k'],
  sampleRate: 48_000,
  source: 'noise',
};
const WAV: Format = { extension: 'wav', args: ['-c:a', 'pcm_s16le'], sampleRate: 8_000, source: 'sine' };

function formatFor(index: number): Format {
  if (index % 13 === 0) return M4A;
  if (index % 17 === 0) return FLAC;
  if (index % 19 === 0) return OGG;
  if (index % 23 === 0) return OPUS;
  if (index === 6 || index === 33) return WAV;
  return {
    ...MP3,
    args: [
      '-c:a',
      'libmp3lame',
      '-b:a',
      MP3_BITRATES[index % MP3_BITRATES.length] ?? '256k',
      '-id3v2_version',
      '3',
    ],
  };
}

function fileName(index: number, title: string): string {
  return `${String(index).padStart(2, '0')} ${title.replaceAll('/', '-').replaceAll(':', '-')}`;
}

function encode(target: string, seconds: number, index: number, format: Format, tags: string[]): void {
  const frequency = 170 + ((index * 13) % 320);
  const source =
    format.source === 'noise'
      ? `anoisesrc=color=pink:amplitude=1:sample_rate=44100:duration=${seconds}`
      : `sine=frequency=${frequency}:sample_rate=44100:duration=${seconds}`;
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      source,
      '-af',
      'volume=0.02',
      '-ac',
      '1',
      '-ar',
      String(format.sampleRate),
      ...tags,
      ...format.args,
      target,
    ],
    { stdio: 'pipe' },
  );
}

export function prepareDemoMusicDir(): string {
  rmSync(SCREENSHOTS_MUSIC_DIR, { recursive: true, force: true });
  mkdirSync(SCREENSHOTS_MUSIC_DIR, { recursive: true });

  let index = 0;
  for (const album of ALBUMS) {
    const albumDir = path.join(SCREENSHOTS_MUSIC_DIR, album.artist, album.album);
    mkdirSync(albumDir, { recursive: true });

    album.tracks.forEach((track, position) => {
      const format = formatFor(index);
      const name = fileName(position + 1, track.title);
      const target = path.join(albumDir, `${name}.${format.extension}`);
      encode(target, track.seconds, index, format, [
        '-metadata',
        `title=${track.title}`,
        '-metadata',
        `artist=${album.artist}`,
        '-metadata',
        `album=${album.album}`,
        '-metadata',
        `album_artist=${album.artist}`,
        '-metadata',
        `date=${album.year}`,
        '-metadata',
        `genre=${album.genre}`,
        '-metadata',
        `track=${position + 1}`,
      ]);
      index += 1;
    });
  }

  const singlesDir = path.join(SCREENSHOTS_MUSIC_DIR, 'Singles');
  mkdirSync(singlesDir, { recursive: true });
  SINGLES.forEach((single, position) => {
    const format = formatFor(index);
    const name = fileName(position + 1, single.title);
    const target = path.join(singlesDir, `${name}.${format.extension}`);
    encode(target, single.seconds, index, format, [
      '-metadata',
      `title=${single.title}`,
      '-metadata',
      `artist=${single.artist}`,
      '-metadata',
      `album=${single.title.includes('Single') ? 'Night Shift' : 'Singles'}`,
      '-metadata',
      `album_artist=${single.artist}`,
      '-metadata',
      'date=2024',
      '-metadata',
      `genre=${single.genre}`,
      '-metadata',
      `track=${position + 1}`,
    ]);
    index += 1;
  });

  return SCREENSHOTS_MUSIC_DIR;
}

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const started = Date.now();
  prepareDemoMusicDir();
  console.log(
    `Seeded ${indexCount()} demo tracks in ${SCREENSHOTS_MUSIC_DIR} (${Math.round((Date.now() - started) / 1000)} s)`,
  );
}

function indexCount(): number {
  return ALBUMS.reduce((total, album) => total + album.tracks.length, SINGLES.length);
}
