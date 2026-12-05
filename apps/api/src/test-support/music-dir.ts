import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/** Real audio fixtures (see the README in that folder for provenance). */
export const FIXTURES_DIR = fileURLToPath(new URL('./fixtures/', import.meta.url));

/** One of the committed test audio files. */
export type FixtureName =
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

export type TempMusicDir = {
  /** Absolute path of the throw-away music root. */
  root: string;
  /** Absolute path for a music-folder-relative path. */
  resolve(relative: string): string;
  /** Create a folder (nested folders allowed) and return its absolute path. */
  mkdir(relative: string): string;
  /** Copy a committed fixture to a relative path. */
  copyFixture(fixture: FixtureName, relative: string): string;
  /** Write any small file (used for non-audio files and invalid extensions). */
  writeFile(relative: string, content: string | Buffer): string;
  /** Remove the whole tree. Safe to call twice. */
  cleanup(): void;
};

/**
 * Creates a real temporary music folder for a test. Tests exercise real file
 * system behaviour, so no mocking: they get an empty root and place files in it.
 */
export function createTempMusicDir(): TempMusicDir {
  const root = mkdtempSync(path.join(tmpdir(), 'undertone-music-'));
  let removed = false;

  const resolve = (relative: string) => {
    const absolute = path.resolve(root, relative);
    if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
      throw new Error(`Refusing to touch a path outside the temp music folder: ${relative}`);
    }
    return absolute;
  };

  return {
    root,
    resolve,
    mkdir(relative) {
      const absolute = resolve(relative);
      mkdirSync(absolute, { recursive: true });
      return absolute;
    },
    copyFixture(fixture, relative) {
      const target = resolve(relative);
      mkdirSync(path.dirname(target), { recursive: true });
      cpSync(path.join(FIXTURES_DIR, fixture), target);
      return target;
    },
    writeFile(relative, content) {
      const target = resolve(relative);
      mkdirSync(path.dirname(target), { recursive: true });
      writeFileSync(target, content);
      return target;
    },
    cleanup() {
      if (removed) return;
      removed = true;
      // Only ever delete what mkdtempSync created under the OS temp folder.
      if (!root.startsWith(path.join(tmpdir(), 'undertone-music-'))) {
        throw new Error(`Refusing to delete a non-test directory: ${root}`);
      }
      rmSync(root, { recursive: true, force: true });
    },
  };
}
