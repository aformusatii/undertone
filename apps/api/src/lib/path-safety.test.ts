import { symlinkSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTempMusicDir, type TempMusicDir } from '../test-support/music-dir.ts';
import {
  assertRealPathInside,
  assertSafeName,
  isSafeRelativePath,
  PathSafetyError,
  resolveAndCheck,
  resolveMusicPath,
} from './path-safety.ts';

let music: TempMusicDir;

beforeEach(() => {
  music = createTempMusicDir();
  music.mkdir('Rock/1990s');
  music.copyFixture('tagged.mp3', 'Rock/1990s/Song A.mp3');
});

afterEach(() => {
  music.cleanup();
});

describe('resolveMusicPath', () => {
  it('resolves nested relative paths inside the music folder', () => {
    expect(resolveMusicPath(music.root, 'Rock/1990s/Song A.mp3')).toBe(
      path.join(music.root, 'Rock/1990s/Song A.mp3'),
    );
    expect(resolveMusicPath(music.root, '')).toBe(path.resolve(music.root));
  });

  it.each([
    '../outside.mp3',
    'Rock/../../outside.mp3',
    '/etc/passwd',
    'C:/Windows/system.ini',
    'Rock\\1990s\\Song A.mp3',
    'Rock/\0evil',
    './Rock',
    'Rock//1990s',
  ])('refuses %j (data-model.md Track.path)', (value) => {
    expect(() => resolveMusicPath(music.root, value)).toThrow(PathSafetyError);
  });

  it('accepts legitimate names that merely contain dots', () => {
    expect(isSafeRelativePath('Rock/1990s/live_set_2023-03-11.mp3')).toBe(true);
    expect(isSafeRelativePath('Rock/1990s/Song..A.mp3')).toBe(true);
    expect(resolveMusicPath(music.root, 'Rock/1990s/Song..A.mp3')).toContain('Song..A.mp3');
  });
});

describe('assertRealPathInside', () => {
  it('accepts files and folders inside the music folder', () => {
    expect(() => assertRealPathInside(music.root, path.join(music.root, 'Rock'))).not.toThrow();
    expect(() =>
      assertRealPathInside(music.root, path.join(music.root, 'Rock/1990s/Song A.mp3')),
    ).not.toThrow();
  });

  it('refuses a symlink that escapes the music folder', () => {
    const outside = createTempMusicDir();
    try {
      symlinkSync(outside.root, path.join(music.root, 'escape'));
      expect(() => resolveAndCheck(music.root, 'escape')).toThrow(/inside the music folder/);
      expect(() => resolveAndCheck(music.root, 'escape/song.mp3')).toThrow(/inside the music folder/);
    } finally {
      outside.cleanup();
    }
  });

  it('allows a symlink that stays inside the music folder', () => {
    symlinkSync(path.join(music.root, 'Rock'), path.join(music.root, 'Alias'));
    expect(() => resolveAndCheck(music.root, 'Alias/1990s/Song A.mp3')).not.toThrow();
  });
});

describe('assertSafeName', () => {
  it('trims and accepts ordinary names', () => {
    expect(assertSafeName('  New folder ')).toBe('New folder');
    expect(assertSafeName('Song A.mp3')).toBe('Song A.mp3');
  });

  it.each(['', '   ', 'a/b', 'a\\b', '..', '.', 'my..folder', 'nul\0'])('refuses %j', (value) => {
    expect(() => assertSafeName(value)).toThrow(PathSafetyError);
  });
});

/**
 * Fuzz the choke point (constitution VI). Path traversal payloads come in many
 * encodings; whatever a malicious folder listing, upload filename or rename
 * suggests, the resolved path must either be refused or stay under MUSIC_DIR.
 */
describe('path confinement fuzzing', () => {
  const hostile = [
    '../outside.mp3',
    '..\\outside.mp3',
    'Rock/../../outside.mp3',
    'Rock/..%2f..%2foutside.mp3',
    '%2e%2e%2foutside.mp3',
    '..%2F..%2Fetc%2Fpasswd',
    '/etc/passwd',
    '//etc/passwd',
    '\\\\server\\share\\song.mp3',
    'C:\\Windows\\win.ini',
    'C:/Windows/win.ini',
    'file:///etc/passwd',
    'Rock/./../outside.mp3',
    'Rock/..',
    'Rock/\0evil.mp3',
    'Rock\u0000',
    '../../../../../../../../etc/shadow',
    'Rock/1990s/.. /outside.mp3',
    'Rock/1990s/.../outside.mp3',
    'Rock/1990s/\u2025/outside.mp3',
    './../outside.mp3',
    'Rock//1990s//Song.mp3',
    'Rock/1990s/Song.mp3/../../../outside.mp3',
    'a'.repeat(4096),
  ];

  it.each(hostile)('never resolves %j outside the music folder', (value) => {
    try {
      const resolved = resolveMusicPath(music.root, value);
      expect(resolved === music.root || resolved.startsWith(`${music.root}/`)).toBe(true);
    } catch (error) {
      expect(error).toBeInstanceOf(PathSafetyError);
    }
  });

  it('keeps random traversal-shaped inputs inside the folder', () => {
    // A tiny deterministic LCG keeps the corpus reproducible and needs no
    // dependency. Dots, separators, percent-encoding and NULs dominate it.
    const alphabet = ['a', 'b', '/', '\\', '.', '%', '2', 'e', 'f', ' ', ':', '\0'];
    let state = 0x5eed;
    const next = (): number => {
      state = (state * 1_103_515_245 + 12_345) & 0x7fff_ffff;
      return state;
    };

    for (let index = 0; index < 500; index += 1) {
      let value = '';
      const length = next() % 40;
      for (let character = 0; character < length; character += 1) {
        value += alphabet[next() % alphabet.length];
      }
      try {
        const resolved = resolveMusicPath(music.root, value);
        expect(resolved === music.root || resolved.startsWith(`${music.root}/`)).toBe(true);
      } catch (error) {
        expect(error).toBeInstanceOf(PathSafetyError);
      }
    }
  });

  it('refuses a symlinked directory chain that leaves the folder', () => {
    const outside = createTempMusicDir();
    try {
      outside.mkdir('secret');
      // The link is inside the music folder but its target is not.
      symlinkSync(outside.root, path.join(music.root, 'link-to-outside'));
      expect(() => resolveAndCheck(music.root, 'link-to-outside/secret')).toThrow(/inside the music folder/);
      // A nested path through a real folder and then the link is caught too.
      expect(() => resolveAndCheck(music.root, 'Rock/../link-to-outside/secret')).toThrow(PathSafetyError);
    } finally {
      outside.cleanup();
    }
  });
});
