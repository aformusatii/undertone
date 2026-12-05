/**
 * The single `<audio>` element (constitution VIII). It is created once by the
 * app shell and never unmounted or re-created, so navigating between sections
 * cannot interrupt playback. Routed pages never own it and never reload it.
 *
 * iOS needs the element in the DOM, with `playsinline`, and playback started
 * from a user gesture; those rules are respected here and in US2.
 */

import { createLiveReconnector, shouldReconnectLive } from './live-reconnect.ts';
import { showNotice } from './notices.ts';

export type EngineStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export type EngineSnapshot = {
  status: EngineStatus;
  trackId: number | null;
  positionMs: number;
  durationMs: number;
  volume: number;
  muted: boolean;
  error: string | null;
  /** True while the element plays a live radio stream: seeking is meaningless. */
  live: boolean;
};

let audio: HTMLAudioElement | null = null;
let endedHandler: (() => void) | null = null;
/** A seek requested before the stream has metadata (restore on reopen). */
let pendingSeekMs: number | null = null;
/** The relay URL of the station that owns the element (null for a track). */
let liveUrl: string | null = null;
/** The owner wants the station playing: a drop then rejoins it automatically. */
let liveDesiredPlaying = false;
let stallTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

/**
 * A live stream that goes quiet without an error event (upstream hang) is a
 * drop too: if no audio has arrived for this long, rejoin the station.
 */
const LIVE_STALL_TIMEOUT_MS = 30_000;

const IDLE: EngineSnapshot = {
  status: 'idle',
  trackId: null,
  positionMs: 0,
  durationMs: 0,
  volume: 0.8,
  muted: false,
  error: null,
  live: false,
};

let snapshot: EngineSnapshot = IDLE;

function publish(patch: Partial<EngineSnapshot>): void {
  snapshot = { ...snapshot, ...patch };
  for (const listener of listeners) listener();
}

export function streamUrl(trackId: number): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}/api/stream/${trackId}`;
}

/** Same-origin relay: the server fetches plain-HTTP/CORS-unfriendly stations. */
export function radioStreamUrl(stationId: number): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}/api/radio/stations/${stationId}/stream`;
}

export function getAudioElement(): HTMLAudioElement | null {
  return audio;
}

/**
 * Live resilience (FR-085): the same relay URL again, so the server opens a
 * fresh upstream connection. Only a few attempts, with a short backoff.
 */
const reconnector = createLiveReconnector({
  reconnect() {
    const element = audio;
    if (!element || liveUrl === null) return;
    element.src = liveUrl;
    element.load();
    publish({ status: 'loading', error: null, live: true, trackId: null, positionMs: 0, durationMs: 0 });
    void play();
  },
  giveUp() {
    publish({ status: 'error', error: 'This station is unavailable.' });
    showNotice('This station is unavailable right now.');
  },
});

function clearStallWatchdog(): void {
  if (stallTimer !== null) clearTimeout(stallTimer);
  stallTimer = null;
}

/** Reconnect when a live stream stops buffering for too long (upstream hang). */
function watchForStall(element: HTMLAudioElement): void {
  if (
    !shouldReconnectLive({
      live: snapshot.live,
      offline: typeof navigator !== 'undefined' && navigator.onLine === false,
      desiredPlaying: liveDesiredPlaying,
    })
  ) {
    return;
  }
  clearStallWatchdog();
  stallTimer = setTimeout(() => {
    stallTimer = null;
    // Audio reached the element meanwhile: not a stall.
    if (element.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA) return;
    reconnector.streamStalled();
  }, LIVE_STALL_TIMEOUT_MS);
}

export function subscribeEngine(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getEngineSnapshot(): EngineSnapshot {
  return snapshot;
}

/** Idempotent: safe to call from a React effect on every mount. */
export function mountAudioEngine(): HTMLAudioElement | null {
  if (typeof document === 'undefined') return null;
  if (audio) return audio;

  const element = document.createElement('audio');
  element.id = 'undertone-audio';
  element.preload = 'metadata';
  // iOS: the element must live in the DOM and advertise inline playback, or
  // locking the screen / switching apps stops the audio (US2, FR-045). It is
  // visually hidden instead of display:none, which some mobile browsers treat
  // as "not rendered".
  element.setAttribute('playsinline', '');
  element.setAttribute('webkit-playsinline', '');
  element.setAttribute('aria-hidden', 'true');
  element.style.position = 'absolute';
  element.style.width = '0';
  element.style.height = '0';
  element.style.opacity = '0';
  element.style.pointerEvents = 'none';
  element.tabIndex = -1;

  element.addEventListener('loadedmetadata', () => {
    publish({ durationMs: Number.isFinite(element.duration) ? element.duration * 1000 : 0 });
    // Restoring a paused position on reopen: the seek only succeeds once the
    // stream knows its duration/seekable range.
    if (pendingSeekMs !== null) {
      const target = pendingSeekMs;
      pendingSeekMs = null;
      element.currentTime = target / 1000;
      publish({ positionMs: target });
    }
  });
  element.addEventListener('timeupdate', () => {
    publish({ positionMs: element.currentTime * 1000 });
  });
  element.addEventListener('play', () => publish({ status: 'playing', error: null }));
  element.addEventListener('pause', () => publish({ status: 'paused' }));
  element.addEventListener('waiting', () => {
    publish({ status: 'loading' });
    watchForStall(element);
  });
  element.addEventListener('stalled', () => watchForStall(element));
  element.addEventListener('playing', () => {
    clearStallWatchdog();
    // The stream is back (or the reconnect succeeded): retries start over.
    if (snapshot.live) reconnector.reset();
    publish({ status: 'playing', error: null });
  });
  element.addEventListener('timeupdate', () => clearStallWatchdog());
  element.addEventListener('volumechange', () => publish({ volume: element.volume, muted: element.muted }));
  element.addEventListener('error', () => {
    // The queue decides what to do with an unplayable file (US1); the engine
    // only reports it so the bar can show a clear message. A network loss is
    // not an unplayable file: it must not skip the queue (FR-048). A live
    // station that drops is not a track either.
    const offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    const live = snapshot.live;
    if (shouldReconnectLive({ live, offline, desiredPlaying: liveDesiredPlaying })) {
      // The owner did not pause: rejoin the station instead of going quiet.
      reconnector.streamFailed();
      return;
    }
    publish({
      status: 'error',
      error: offline
        ? 'Connection lost.'
        : live
          ? 'This station is unavailable.'
          : 'This file could not be played.',
    });
    showNotice(
      offline
        ? 'Connection lost. Playback will resume when you are back online.'
        : live
          ? 'This station is unavailable right now.'
          : 'This file could not be played. Skipping to the next track.',
    );
  });
  element.addEventListener('ended', () => {
    // A live stream has no end: this is a drop, not a finished track.
    if (snapshot.live) {
      if (
        shouldReconnectLive({
          live: true,
          offline: typeof navigator !== 'undefined' && navigator.onLine === false,
          desiredPlaying: liveDesiredPlaying,
        })
      ) {
        reconnector.streamEnded();
        return;
      }
      publish({ status: 'paused', positionMs: 0 });
      return;
    }
    publish({ status: 'paused', positionMs: 0 });
    endedHandler?.();
  });

  document.body.append(element);
  audio = element;
  publish({ volume: element.volume, muted: element.muted });
  return element;
}

export type LoadOptions = { autoplay?: boolean; startAtMs?: number };

export function loadTrack(trackId: number, options: LoadOptions = {}): void {
  const element = mountAudioEngine();
  if (!element) return;

  // A track replaces the station: no live reconnect can follow it.
  liveUrl = null;
  liveDesiredPlaying = false;
  clearStallWatchdog();
  reconnector.reset();

  element.src = streamUrl(trackId);
  pendingSeekMs = options.startAtMs !== undefined && options.startAtMs > 0 ? options.startAtMs : null;
  element.load();
  publish({
    status: 'loading',
    trackId,
    positionMs: options.startAtMs ?? 0,
    durationMs: 0,
    error: null,
    live: false,
  });
  if (pendingSeekMs !== null && element.readyState >= HTMLMediaElement.HAVE_METADATA) {
    const target = pendingSeekMs;
    pendingSeekMs = null;
    element.currentTime = target / 1000;
    publish({ positionMs: target });
  }
  if (options.autoplay !== false) void play();
}

/** Plays a live radio stream (already same-origin, through the relay). */
export function loadStream(url: string, options: { autoplay?: boolean } = {}): void {
  const element = mountAudioEngine();
  if (!element) return;

  pendingSeekMs = null;
  liveUrl = url;
  liveDesiredPlaying = options.autoplay !== false;
  clearStallWatchdog();
  reconnector.reset();
  element.src = url;
  element.load();
  publish({
    status: 'loading',
    trackId: null,
    positionMs: 0,
    durationMs: 0,
    error: null,
    live: true,
  });
  if (options.autoplay !== false) void play();
}

/** Clears playback when the queue is emptied. The element itself stays alive. */
export function unloadAudio(): void {
  pendingSeekMs = null;
  liveUrl = null;
  liveDesiredPlaying = false;
  clearStallWatchdog();
  reconnector.reset();
  if (audio) {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  snapshot = { ...IDLE, volume: snapshot.volume, muted: snapshot.muted };
  for (const listener of listeners) listener();
}

export async function play(): Promise<void> {
  const element = mountAudioEngine();
  if (!element || element.src === '') return;
  try {
    await element.play();
    // The owner asked for it: a later drop rejoins the station (US8).
    if (snapshot.live) liveDesiredPlaying = true;
  } catch {
    // Autoplay policies reject play() without a gesture; the bar then shows
    // paused and the next click starts playback.
    publish({ status: 'paused' });
  }
}

export function pause(): void {
  if (snapshot.live) {
    // The owner paused: do not fight him by reconnecting.
    liveDesiredPlaying = false;
    clearStallWatchdog();
    reconnector.reset();
  }
  audio?.pause();
}

export function togglePlayback(): void {
  if (!audio) return;
  if (audio.paused) void play();
  else pause();
}

export function seek(positionMs: number): void {
  if (!audio) return;
  // A live stream has no timeline to move along (US8#5).
  if (snapshot.live) return;
  const duration = Number.isFinite(audio.duration) ? audio.duration * 1000 : 0;
  const clamped = Math.min(Math.max(positionMs, 0), duration || positionMs);
  if (audio.readyState < HTMLMediaElement.HAVE_METADATA) {
    pendingSeekMs = clamped;
    publish({ positionMs: clamped });
    return;
  }
  audio.currentTime = clamped / 1000;
  publish({ positionMs: clamped });
}

export function seekBy(deltaMs: number): void {
  if (!audio || snapshot.live) return;
  seek(audio.currentTime * 1000 + deltaMs);
}

export function setVolume(volume: number): void {
  const element = mountAudioEngine();
  if (!element) return;
  element.volume = Math.min(1, Math.max(0, volume));
  if (element.volume > 0 && element.muted) element.muted = false;
  // Publish now: `volumechange` is asynchronous (and not guaranteed in every
  // browser), while the bar's slider must reflect the new value immediately.
  publish({ volume: element.volume, muted: element.muted });
}

export function setMuted(muted: boolean): void {
  const element = mountAudioEngine();
  if (!element) return;
  element.muted = muted;
  publish({ volume: element.volume, muted: element.muted });
}

export function toggleMute(): void {
  const element = mountAudioEngine();
  if (!element) return;
  element.muted = !element.muted;
  publish({ volume: element.volume, muted: element.muted });
}

/** US1 wires this to the queue's end-of-track advance. */
export function setEndedHandler(handler: (() => void) | null): void {
  endedHandler = handler;
}

/** Exported for tests and for the player bar's time display. */
export function formatTime(positionMs: number): string {
  if (!Number.isFinite(positionMs) || positionMs < 0) return '0:00';
  const totalSeconds = Math.floor(positionMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, '0')}`;
}
