import { realpathSync } from 'node:fs';
import path from 'node:path';

/**
 * The single choke point for every filesystem path the API touches
 * (constitution VI, FR-003). Nothing in features/ builds a path without it.
 *
 * Rules:
 * - input is relative to MUSIC_DIR, POSIX-style; absolute paths are refused
 * - no NUL, no backslash, no "." or ".." segments
 * - the resolved path must stay inside the canonical music folder
 * - symlinks are resolved too, so a link pointing outside is refused
 */
export class PathSafetyError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PathSafetyError';
  }
}

/** True when `value` is a safe music-folder-relative path ("" is the root). */
export function isSafeRelativePath(value: string): boolean {
  if (value.includes('\0') || value.includes('\\')) return false;
  if (value.startsWith('/')) return false;
  if (/^[a-zA-Z]:/.test(value)) return false;
  if (value === '') return true;
  return value.split('/').every((segment) => segment !== '' && segment !== '.' && segment !== '..');
}

/**
 * Resolves a folder/file path against the music root. Does not touch the disk,
 * so it is also used for "to be created" paths.
 */
export function resolveMusicPath(musicDir: string, relative: string): string {
  if (typeof relative !== 'string') {
    throw new PathSafetyError('Path must be a string.');
  }
  if (!isSafeRelativePath(relative)) {
    throw new PathSafetyError('Path must stay inside the music folder (no "..", absolute paths or NUL).');
  }

  const root = path.resolve(musicDir);
  const absolute = path.resolve(root, relative);
  if (absolute !== root && !absolute.startsWith(`${root}${path.sep}`)) {
    throw new PathSafetyError('Path must stay inside the music folder.');
  }
  return absolute;
}

/**
 * Resolves symlinks of the deepest part of `absolute` that exists, then checks
 * the real location is still inside the real music folder. This blocks a
 * symlink inside the folder that points outside it.
 */
export function assertRealPathInside(musicDir: string, absolute: string): void {
  const rootReal = realpathSync(path.resolve(musicDir));

  let existing = path.resolve(absolute);
  const suffix: string[] = [];
  for (;;) {
    try {
      realpathSync(existing);
      break;
    } catch {
      const parent = path.dirname(existing);
      if (parent === existing) break; // filesystem root; nothing exists
      suffix.unshift(path.basename(existing));
      existing = parent;
    }
  }

  let realTarget: string;
  try {
    realTarget = path.resolve(realpathSync(existing), ...suffix);
  } catch {
    throw new PathSafetyError('Path cannot be resolved inside the music folder.');
  }

  if (realTarget !== rootReal && !realTarget.startsWith(`${rootReal}${path.sep}`)) {
    throw new PathSafetyError('Path must stay inside the music folder (symlink escape refused).');
  }
}

/** Resolve + symlink-check in one call. Use before any read or write. */
export function resolveAndCheck(musicDir: string, relative: string): string {
  const absolute = resolveMusicPath(musicDir, relative);
  assertRealPathInside(musicDir, absolute);
  return absolute;
}

/** A single file/folder name (no separators, not "." or "..", no NUL). */
export function assertSafeName(name: string): string {
  const trimmed = name.trim();
  if (trimmed === '') throw new PathSafetyError('Name is required.');
  if (trimmed.length > 255) throw new PathSafetyError('Name is too long.');
  if (trimmed.includes('\0')) throw new PathSafetyError('Names cannot contain a NUL character.');
  if (trimmed.includes('/') || trimmed.includes('\\')) {
    throw new PathSafetyError('Names cannot contain a path separator.');
  }
  if (trimmed === '.' || trimmed === '..' || trimmed.includes('..')) {
    throw new PathSafetyError('Names cannot contain "..".');
  }
  return trimmed;
}
