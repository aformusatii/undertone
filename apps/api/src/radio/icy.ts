/**
 * ICY metadata parsing (US8#5, FR-083).
 *
 * Icecast/Shoutcast insert a text block into the audio byte stream every
 * `icy-metaint` bytes: a one-byte length (in 16-byte units) followed by the
 * metadata, padded with NULs. The metadata usually carries
 * `StreamTitle='Artist - Song';`. Stations that send no `icy-metaint` header
 * simply get a parser that always answers null.
 *
 * The parser is pure and synchronous: the relay feeds it the exact bytes it
 * also passes to the browser, so now-playing costs one pass and no buffering
 * of the whole stream.
 */

const DECODER = new TextDecoder('latin1');

export function extractStreamTitle(metadata: string): string | null {
  const match = /StreamTitle='((?:\\.|[^'\\])*)'/i.exec(metadata);
  if (!match || match[1] === undefined) return null;
  const title = match[1].replace(/\\(['\\])/g, '$1').trim();
  return title === '' ? null : title;
}

export type IcyMetadataParser = {
  /** Returns a new title when this chunk completes a metadata block. */
  push(chunk: Uint8Array): string | null;
};

export function createIcyMetadataParser(metaint: number | null): IcyMetadataParser {
  if (metaint === null || !Number.isInteger(metaint) || metaint <= 0) {
    return { push: () => null };
  }

  const interval = metaint;
  let audioRemaining = interval;
  let metadataLength = 0;
  let metadata = new Uint8Array(0);
  let metadataRead = 0;

  return {
    push(chunk) {
      let title: string | null = null;

      for (const byte of chunk) {
        if (metadataLength > 0) {
          metadata[metadataRead] = byte;
          metadataRead += 1;
          if (metadataRead === metadataLength) {
            const text = DECODER.decode(metadata).replaceAll(String.fromCharCode(0), '');
            const found = extractStreamTitle(text);
            if (found !== null) title = found;
            metadataLength = 0;
            metadataRead = 0;
            audioRemaining = interval;
          }
          continue;
        }

        if (audioRemaining > 0) {
          audioRemaining -= 1;
          continue;
        }

        metadataLength = byte * 16;
        if (metadataLength === 0) {
          audioRemaining = interval;
          continue;
        }
        metadata = new Uint8Array(metadataLength);
        metadataRead = 0;
      }

      return title;
    },
  };
}

export type IcyStreamFilter = {
  /** Audio bytes without the ICY metadata, plus a title when one completed. */
  push(chunk: Uint8Array): { audio: Uint8Array; title: string | null };
};

/**
 * Strips the ICY metadata from the passthrough stream. The browser receives
 * pure audio (and no `icy-metaint` header), so every browser can decode it;
 * the server keeps the metadata for now-playing.
 */
export function createIcyStreamFilter(metaint: number | null): IcyStreamFilter {
  if (metaint === null || !Number.isInteger(metaint) || metaint <= 0) {
    return { push: (chunk) => ({ audio: chunk, title: null }) };
  }

  const interval = metaint;
  let audioRemaining = interval;
  let metadataLength = 0;
  let metadata = new Uint8Array(0);
  let metadataRead = 0;

  return {
    push(chunk) {
      const audio = new Uint8Array(chunk.length);
      let written = 0;
      let title: string | null = null;

      for (const byte of chunk) {
        if (metadataLength > 0) {
          metadata[metadataRead] = byte;
          metadataRead += 1;
          if (metadataRead === metadataLength) {
            const text = DECODER.decode(metadata).replaceAll(String.fromCharCode(0), '');
            const found = extractStreamTitle(text);
            if (found !== null) title = found;
            metadataLength = 0;
            metadataRead = 0;
            audioRemaining = interval;
          }
          continue;
        }

        if (audioRemaining > 0) {
          audio[written] = byte;
          written += 1;
          audioRemaining -= 1;
          continue;
        }

        metadataLength = byte * 16;
        if (metadataLength === 0) {
          audioRemaining = interval;
          continue;
        }
        metadata = new Uint8Array(metadataLength);
        metadataRead = 0;
      }

      return { audio: audio.subarray(0, written), title };
    },
  };
}

export type NowPlayingEntry = { title: string; updatedAt: string };

/**
 * The latest title per station. The relay writes, `/nowplaying` reads. Entries
 * expire after `ttlMs` so a station that stopped sending metadata does not show
 * a song forever.
 */
export type NowPlayingCache = {
  set(stationId: number, title: string): void;
  get(stationId: number): NowPlayingEntry | null;
  clear(stationId: number): void;
};

export function createNowPlayingCache(ttlMs = 15 * 60_000): NowPlayingCache {
  const entries = new Map<number, { title: string; updatedAt: number }>();
  return {
    set(stationId, title) {
      entries.set(stationId, { title, updatedAt: Date.now() });
    },
    get(stationId) {
      const entry = entries.get(stationId);
      if (!entry) return null;
      if (Date.now() - entry.updatedAt > ttlMs) {
        entries.delete(stationId);
        return null;
      }
      return { title: entry.title, updatedAt: new Date(entry.updatedAt).toISOString() };
    },
    clear(stationId) {
      entries.delete(stationId);
    },
  };
}
