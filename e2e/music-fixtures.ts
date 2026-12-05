import { cpSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Deterministic music folder for each e2e run. It is a real folder outside the
 * repository: tests may add/remove files externally to simulate the owner's
 * other tools, and the app must pick the changes up.
 *
 * `playwright.config.ts` calls `prepareE2eMusicDir()` once (in the main
 * process); workers inherit E2E_MUSIC_DIR_PREPARED and never reset it mid-run.
 */
export const E2E_MUSIC_DIR = process.env.E2E_MUSIC_DIR ?? path.join(tmpdir(), 'undertone-e2e-music');

const FIXTURES_DIR = fileURLToPath(new URL('../apps/api/src/test-support/fixtures/', import.meta.url));

export type E2eFixture =
  | 'tagged.mp3'
  | 'tagged.m4a'
  | 'tagged.flac'
  | 'tagged.ogg'
  | 'tagged.opus'
  | 'tagged.wav'
  | 'untagged.mp3'
  | 'untagged.m4a'
  | 'untagged.flac'
  | 'untagged.ogg'
  | 'untagged.opus'
  | 'untagged.wav';

export function musicFilePath(relativePath: string): string {
  const absolute = path.resolve(E2E_MUSIC_DIR, relativePath);
  if (!absolute.startsWith(`${path.resolve(E2E_MUSIC_DIR)}${path.sep}`)) {
    throw new Error(`Refusing a path outside the e2e music folder: ${relativePath}`);
  }
  return absolute;
}

function parent(relativePath: string): void {
  mkdirSync(path.dirname(musicFilePath(relativePath)), { recursive: true });
}

/** Copies a committed fixture into the music folder (adds a file externally). */
export function addFileToMusicDir(relativePath: string, fixture: E2eFixture = 'tagged.mp3'): string {
  const target = musicFilePath(relativePath);
  parent(relativePath);
  cpSync(path.join(FIXTURES_DIR, fixture), target);
  return target;
}

/** Writes a small text file (non-audio files must be ignored by the app). */
export function writeFileToMusicDir(relativePath: string, content: string | Buffer): string {
  const target = musicFilePath(relativePath);
  parent(relativePath);
  writeFileSync(target, content);
  return target;
}

/**
 * Writes a real, decodable WAV tone. The committed fixtures are deliberately
 * short (~2 s), which makes playback/persistence assertions race the track end;
 * these generated files give US1 a stable 20–30 s timeline without adding
 * binary fixtures to the repository.
 */
export function writeToneWav(relativePath: string, seconds = 24, frequency = 440): string {
  const sampleRate = 8_000;
  const channels = 1;
  const bitsPerSample = 16;
  const sampleCount = Math.floor(sampleRate * seconds);
  const dataSize = sampleCount * channels * (bitsPerSample / 8);
  const buffer = Buffer.alloc(44 + dataSize);

  buffer.write('RIFF', 0);
  buffer.writeUInt32LE(36 + dataSize, 4);
  buffer.write('WAVE', 8);
  buffer.write('fmt ', 12);
  buffer.writeUInt32LE(16, 16);
  buffer.writeUInt16LE(1, 20); // PCM
  buffer.writeUInt16LE(channels, 22);
  buffer.writeUInt32LE(sampleRate, 24);
  buffer.writeUInt32LE(sampleRate * channels * (bitsPerSample / 8), 28);
  buffer.writeUInt16LE(channels * (bitsPerSample / 8), 32);
  buffer.writeUInt16LE(bitsPerSample, 34);
  buffer.write('data', 36);
  buffer.writeUInt32LE(dataSize, 40);

  for (let sample = 0; sample < sampleCount; sample++) {
    const value = Math.sin((2 * Math.PI * frequency * sample) / sampleRate) * 0.08 * 32767;
    buffer.writeInt16LE(Math.round(value), 44 + sample * 2);
  }

  return writeFileToMusicDir(relativePath, buffer);
}

/** Deletes a file externally. */
export function removeFileFromMusicDir(relativePath: string): void {
  rmSync(musicFilePath(relativePath), { force: true });
}

/** The folder structure every e2e test may rely on. */
export function resetMusicDir(): string {
  rmSync(E2E_MUSIC_DIR, { recursive: true, force: true });
  mkdirSync(E2E_MUSIC_DIR, { recursive: true });

  // A 12-track folder: "play the 5th of 12" and queue-the-rest scenarios.
  // Generated 24 s WAVs keep titles as file names and give playback a stable
  // timeline for position/queue assertions.
  for (let index = 1; index <= 12; index++) {
    writeToneWav(`Rock/1990s/Song ${String(index).padStart(2, '0')}.wav`, 24, 220 + index * 10);
  }

  // Longer tracks for seek/previous/resume scenarios (previous threshold > 3 s).
  for (let index = 1; index <= 3; index++) {
    writeToneWav(`Long/Tone 0${index}.wav`, 30, 330 + index * 20);
  }

  // Unicode names, tags, and a second folder level.
  addFileToMusicDir('Jazz/Late Night/Chișinău Rain.mp3', 'tagged.flac');
  addFileToMusicDir('Jazz/Late Night/Câmpeanu — Last Order.ogg', 'tagged.ogg');

  // Untagged files: the file name becomes the Title, other fields stay blank.
  addFileToMusicDir('Loose Song.mp3', 'untagged.mp3');
  addFileToMusicDir('To sort/live_set_2023-03-11.mp3', 'untagged.mp3');
  addFileToMusicDir('To sort/take-02.wav', 'untagged.wav');

  // A folder with more than 100 tracks: the Add-to-playlist count confirmation
  // (US6 acceptance 3). Copied from the tiny fixture so the repo stays small.
  // The "zz" prefix keeps these untagged titles on the LAST library page, so
  // the other suites' first page is exactly as it was before this folder.
  for (let index = 1; index <= 101; index++) {
    addFileToMusicDir(`Big/Hundred/zz Track ${String(index).padStart(3, '0')}.ogg`, 'untagged.ogg');
  }

  // Recognised by extension but not decodable: the player must skip it.
  writeFileToMusicDir('To sort/broken.wav', 'this is not an audio stream');

  // Non-audio and hidden entries must never show up in the app.
  writeFileToMusicDir('To sort/notes.txt', 'not audio');
  writeFileToMusicDir('.staging/ignored.mp3', 'hidden folder');

  return E2E_MUSIC_DIR;
}

/** Runs once in the Playwright main process, before the web server starts. */
export function prepareE2eMusicDir(): void {
  resetMusicDir();
  process.env.E2E_MUSIC_DIR_PREPARED = '1';
}

/** True when a relative path currently exists in the e2e music folder. */
export function musicFileExists(relativePath: string): boolean {
  try {
    return statSync(musicFilePath(relativePath)).isFile();
  } catch {
    return false;
  }
}

/** Files currently on disk under a folder, for delete/move assertions. */
export function listMusicDir(relativePath = ''): string[] {
  return readdirSync(path.join(E2E_MUSIC_DIR, relativePath));
}
