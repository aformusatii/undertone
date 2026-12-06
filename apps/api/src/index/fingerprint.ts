import { createHash } from 'node:crypto';
import { open } from 'node:fs/promises';

/**
 * Track identity fingerprint (research.md §2): SHA-256 over
 * `first 64 KiB ‖ last 64 KiB ‖ uint64-le file size`.
 *
 * Reading at most 128 KiB per file keeps a 20k-track rescan fast while the
 * combination still makes a false match between two real audio files
 * effectively impossible. It is used only to recognise *external* moves and
 * renames; the integer Track.id is the stable identity inside the app.
 */
export const FINGERPRINT_SAMPLE_BYTES = 64 * 1024;

export function fingerprintParts(first: Buffer, last: Buffer, size: number): string {
  const sizeBuffer = Buffer.alloc(8);
  sizeBuffer.writeBigUInt64LE(BigInt(size));
  return createHash('sha256').update(first).update(last).update(sizeBuffer).digest('hex');
}

export async function fingerprintFile(filePath: string): Promise<string> {
  const handle = await open(filePath, 'r');
  try {
    const { size } = await handle.stat();
    const sample = Math.min(FINGERPRINT_SAMPLE_BYTES, size);

    const first = Buffer.alloc(sample);
    if (sample > 0) await handle.read(first, 0, sample, 0);

    const last = Buffer.alloc(sample);
    if (sample > 0) await handle.read(last, 0, sample, size - sample);

    return fingerprintParts(first, last, size);
  } finally {
    await handle.close();
  }
}
