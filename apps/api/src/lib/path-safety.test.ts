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
