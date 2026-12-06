/**
 * Media Session wiring (FR-044/045, US2). The operating system's surface — lock
 * screen, notification shade, headset buttons, car head unit — receives text
 * only: title, artist and album. Artwork is never supplied (constitution II),
 * so `artwork` is deliberately absent from every metadata object.
 *
 * The mapping is pure and exported so it is unit-tested without a browser; the
 * audio engine wires it to the real `navigator.mediaSession`.
 */

import type { EngineStatus } from './audio-engine.ts';

export type MediaSessionItem =
  | { kind: 'track'; title: string; artist?: string | null; album?: string | null }
  | { kind: 'radio'; stationName: string; nowPlaying?: string | null };

export type MediaMetadataFields = { title: string; artist: string; album: string };

export type MediaPlaybackState = 'none' | 'paused' | 'playing';

export type MediaSessionHandlers = {
  play(): void;
  pause(): void;
  stop(): void;
  next(): void;
  previous(): void;
  seekTo(seconds: number): void;
};

export type ActionDetails = { seekTime?: number };
type ActionHandler = (details?: ActionDetails) => void;

export type MediaSessionLike = {
  metadata: unknown;
  playbackState: string;
  setActionHandler(action: string, handler: ActionHandler | null): void;
};

/** The actions every supported browser can drive from the OS surface. */
export const MEDIA_ACTION_HANDLERS = [
  'play',
  'pause',
  'stop',
  'nexttrack',
  'previoustrack',
  'seekto',
] as const;

export const APP_NAME = 'Undertone';
/**
 * The text shown by the OS controls. Track metadata wins; a station uses its
 * name and the stream's current song as the artist, updating as ICY metadata
 * changes ("LIVE" when the stream does not say).
 */
export function metadataFields(item: MediaSessionItem | null): MediaMetadataFields | null {
  if (item === null) return null;
  if (item.kind === 'radio') {
    const nowPlaying = item.nowPlaying?.trim();
    return {
      title: item.stationName,
      artist: nowPlaying !== undefined && nowPlaying !== '' ? nowPlaying : 'LIVE',
      album: '',
    };
  }
  return {
    title: item.title,
    artist: item.artist?.trim() || 'Unknown artist',
    album: item.album?.trim() ?? '',
  };
}

/** ux.md §6: app name while paused, `▶ Title — Artist` while playing. */
export function tabTitle(item: MediaSessionItem | null, playing: boolean): string {
  const fields = metadataFields(item);
  if (fields === null || !playing) return APP_NAME;
  return `▶ ${fields.title} — ${fields.artist}`;
}

export function playbackState(status: EngineStatus): MediaPlaybackState {
  if (status === 'idle') return 'none';
  if (status === 'playing' || status === 'loading') return 'playing';
  return 'paused';
}

function defaultCreateMetadata(fields: MediaMetadataFields): unknown {
  // `typeof` guards against browsers without MediaMetadata (and Node tests).
  if (typeof MediaMetadata === 'function') {
    return new MediaMetadata({ ...fields });
  }
  return fields;
}

export function syncMediaSession(
  mediaSession: MediaSessionLike,
  input: {
    item: MediaSessionItem | null;
    status: EngineStatus;
    createMetadata?: (fields: MediaMetadataFields) => unknown;
  },
): void {
  const fields = metadataFields(input.item);
  const createMetadata = input.createMetadata ?? defaultCreateMetadata;
  mediaSession.metadata = fields === null ? null : createMetadata(fields);
  mediaSession.playbackState = playbackState(input.status);
}

/**
 * Registers the OS controls. `stop` pauses and returns to the start without
 * clearing the queue, so the owner keeps his place in the app. Browsers that do
 * not support a given action throw from `setActionHandler`; that never breaks
 * the rest.
 */
export function registerMediaSessionHandlers(
  mediaSession: MediaSessionLike,
  handlers: MediaSessionHandlers,
): () => void {
  const actions: Record<(typeof MEDIA_ACTION_HANDLERS)[number], ActionHandler> = {
    play: () => handlers.play(),
    pause: () => handlers.pause(),
    stop: () => handlers.stop(),
    nexttrack: () => handlers.next(),
    previoustrack: () => handlers.previous(),
    seekto: (details) => {
      if (details?.seekTime === undefined) return;
      handlers.seekTo(details.seekTime);
    },
  };

  for (const action of MEDIA_ACTION_HANDLERS) {
    try {
      mediaSession.setActionHandler(action, actions[action]);
    } catch {
      // Unsupported action in this browser: the rest still work.
    }
  }

  return () => {
    for (const action of MEDIA_ACTION_HANDLERS) {
      try {
        mediaSession.setActionHandler(action, null);
      } catch {
        // ignore
      }
    }
  };
}

/** The real API, or null in browsers (and tests) without Media Session. */
export function getMediaSession(): MediaSessionLike | null {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return null;
  return navigator.mediaSession as unknown as MediaSessionLike;
}
