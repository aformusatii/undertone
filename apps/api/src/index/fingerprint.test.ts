import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTempMusicDir, type TempMusicDir } from '../test-support/music-dir.ts';
import { FINGERPRINT_SAMPLE_BYTES, fingerprintFile, fingerprintParts } from './fingerprint.ts';

let music: TempMusicDir;

beforeEach(() => {
  music = createTempMusicDir();
});

afterEach(() => {
  music.cleanup();
});

describe('fingerprintFile', () => {
  it('gives identical copies at different paths the same fingerprint', async () => {
    const first = music.copyFixture('tagged.mp3', 'a/song.mp3');
    const second = music.copyFixture('tagged.mp3', 'b/renamed.mp3');
    expect(await fingerprintFile(first)).toBe(await fingerprintFile(second));
  });

  it('differs for same-size files with different content', async () => {
    const a = music.writeFile('same-size-a.bin', 'A'.repeat(2048));
    const b = music.writeFile('same-size-b.bin', 'B'.repeat(2048));
    const hashA = await fingerprintFile(a);
    const hashB = await fingerprintFile(b);
    expect(hashA).not.toBe(hashB);
  });

  it('treats a byte-identical copy as the same track (move detection)', async () => {
    const a = music.writeFile('a.mp3', Buffer.alloc(200_000, 1));
    const b = music.writeFile('b.mp3', Buffer.alloc(200_000, 1));
    expect(await fingerprintFile(a)).toBe(await fingerprintFile(b));
  });

  it('streams large files without loading them whole', async () => {
    const size = 3 * 1024 * 1024 + 17;
    const large = music.writeFile('large.flac', Buffer.alloc(size, 7));
    const started = Date.now();
    const hash = await fingerprintFile(large);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(Date.now() - started).toBeLessThan(2000);
    // Deterministic for the same bytes.
    expect(await fingerprintFile(large)).toBe(hash);
  });

  it('handles empty files and files shorter than the sample window', async () => {
    const empty = music.writeFile('empty.mp3', Buffer.alloc(0));
    const tiny = music.writeFile('tiny.mp3', Buffer.from('tiny'));
    expect(await fingerprintFile(empty)).toMatch(/^[0-9a-f]{64}$/);
    expect(await fingerprintFile(tiny)).toMatch(/^[0-9a-f]{64}$/);
    expect(await fingerprintFile(empty)).not.toBe(await fingerprintFile(tiny));
  });
});

describe('fingerprintParts', () => {
  it('includes the size in the hash', () => {
    const first = Buffer.from('same');
    expect(fingerprintParts(first, first, 10)).not.toBe(fingerprintParts(first, first, 11));
  });

  it('reads at most 64 KiB from each end', () => {
    expect(FINGERPRINT_SAMPLE_BYTES).toBe(65536);
  });
});
