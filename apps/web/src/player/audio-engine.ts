/**
 * The single `<audio>` element (constitution VIII). It is created once by the
 * app shell and never unmounted or re-created, so navigating between sections
 * cannot interrupt playback. Routed pages never own it and never reload it.
 *
 * iOS needs the element in the DOM, with `playsinline`, and playback started
 * from a user gesture; those rules are respected here and in US2.
 */

export type EngineStatus = 'idle' | 'loading' | 'playing' | 'paused' | 'error';

export type EngineSnapshot = {
  status: EngineStatus;
  trackId: number | null;
  positionMs: number;
  durationMs: number;
  volume: number;
  muted: boolean;
  error: string | null;
};

let audio: HTMLAudioElement | null = null;
let endedHandler: (() => void) | null = null;
const listeners = new Set<() => void>();

const IDLE: EngineSnapshot = {
  status: 'idle',
  trackId: null,
  positionMs: 0,
  durationMs: 0,
  volume: 0.8,
  muted: false,
  error: null,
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

export function getAudioElement(): HTMLAudioElement | null {
  return audio;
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
  element.setAttribute('playsinline', '');
  element.setAttribute('aria-hidden', 'true');
  element.style.display = 'none';

  element.addEventListener('loadedmetadata', () => {
    publish({ durationMs: Number.isFinite(element.duration) ? element.duration * 1000 : 0 });
  });
  element.addEventListener('timeupdate', () => {
    publish({ positionMs: element.currentTime * 1000 });
  });
  element.addEventListener('play', () => publish({ status: 'playing', error: null }));
  element.addEventListener('pause', () => publish({ status: 'paused' }));
  element.addEventListener('waiting', () => publish({ status: 'loading' }));
  element.addEventListener('playing', () => publish({ status: 'playing', error: null }));
  element.addEventListener('volumechange', () => publish({ volume: element.volume, muted: element.muted }));
  element.addEventListener('error', () => {
    // The queue decides what to do with an unplayable file (US1); the engine
    // only reports it so the bar can show a clear message.
    publish({ status: 'error', error: 'This file could not be played.' });
  });
  element.addEventListener('ended', () => {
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

  element.src = streamUrl(trackId);
  element.load();
  publish({
    status: 'loading',
    trackId,
    positionMs: options.startAtMs ?? 0,
    durationMs: 0,
    error: null,
  });
  if (options.startAtMs !== undefined && options.startAtMs > 0) {
    element.currentTime = options.startAtMs / 1000;
  }
  if (options.autoplay !== false) void play();
}

export async function play(): Promise<void> {
  const element = mountAudioEngine();
  if (!element || element.src === '') return;
  try {
    await element.play();
  } catch {
    // Autoplay policies reject play() without a gesture; the bar then shows
    // paused and the next click starts playback.
    publish({ status: 'paused' });
  }
}

export function pause(): void {
  audio?.pause();
}

export function togglePlayback(): void {
  if (!audio) return;
  if (audio.paused) void play();
  else pause();
}

export function seek(positionMs: number): void {
  if (!audio) return;
  const duration = Number.isFinite(audio.duration) ? audio.duration * 1000 : 0;
  const clamped = Math.min(Math.max(positionMs, 0), duration || positionMs);
  audio.currentTime = clamped / 1000;
  publish({ positionMs: clamped });
}

export function seekBy(deltaMs: number): void {
  if (!audio) return;
  seek(audio.currentTime * 1000 + deltaMs);
}

export function setVolume(volume: number): void {
  const element = mountAudioEngine();
  if (!element) return;
  element.volume = Math.min(1, Math.max(0, volume));
  if (element.volume > 0 && element.muted) element.muted = false;
}

export function setMuted(muted: boolean): void {
  const element = mountAudioEngine();
  if (!element) return;
  element.muted = muted;
}

export function toggleMute(): void {
  const element = mountAudioEngine();
  if (!element) return;
  element.muted = !element.muted;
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
