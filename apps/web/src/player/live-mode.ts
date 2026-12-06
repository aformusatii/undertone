import type { RadioDirectoryEntry, RadioStation } from '@app/shared';
import { formatTime, getEngineSnapshot, loadStream, pause, play, radioStreamUrl } from './audio-engine.ts';
import { queueStore } from './queue.ts';

/**
 * Live radio playback (US8#5–#8, FR-081/082).
 *
 * A station is not a queue entry: starting one clears the track queue and the
 * single <audio> element plays the server-side relay, so stations can never
 * appear in tracks, the library, playlists or the queue. The state lives at
 * module level (like the queue) so navigation never stops a station.
 *
 * `elapsedMs` is *listening* time, not a seek position: it advances only while
 * the stream is actually playing, and survives a reload so the owner can see
 * where he left off (the restored station itself starts paused).
 */

export type LiveStation = {
  /** null for a directory preview that was never saved. */
  id: number | null;
  name: string;
  url: string;
  note?: string | null;
  genreTags?: string[];
  country?: string | null;
  codec?: string | null;
  bitrateKbps?: number | null;
};

export type LiveState = {
  station: LiveStation | null;
  elapsedMs: number;
  nowPlaying: string | null;
};

export function radioStationToLive(station: RadioStation): LiveStation {
  return {
    id: station.id,
    name: station.name,
    url: station.url,
    note: station.note ?? null,
    genreTags: station.genreTags ?? [],
    country: station.country ?? null,
    codec: station.codec ?? null,
    bitrateKbps: station.bitrateKbps ?? null,
  };
}

/** The persisted shape; previews (id null) are never saved. */
export function liveStationToRadio(station: LiveStation): RadioStation | null {
  if (station.id === null) return null;
  return {
    id: station.id,
    name: station.name,
    url: station.url,
    note: station.note ?? null,
    genreTags: station.genreTags ?? [],
    country: station.country ?? null,
    codec: station.codec ?? null,
    bitrateKbps: station.bitrateKbps ?? null,
    position: 0,
    addedAt: new Date().toISOString(),
  };
}

let state: LiveState = { station: null, elapsedMs: 0, nowPlaying: null };
const listeners = new Set<() => void>();
let ticker: ReturnType<typeof setInterval> | null = null;
let poller: ReturnType<typeof setInterval> | null = null;

function publish(): void {
  for (const listener of listeners) listener();
}

function setState(next: LiveState): void {
  state = next;
  publish();
}

export function getLiveState(): LiveState {
  return state;
}

export function subscribeLive(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** One ticker for the process: counts only time actually spent playing. */
function ensureTicker(): void {
  if (ticker !== null) return;
  ticker = setInterval(() => {
    if (state.station === null) return;
    const engine = getEngineSnapshot();
    if (engine.live && engine.status === 'playing') {
      setState({ ...state, elapsedMs: state.elapsedMs + 1_000 });
    }
  }, 1_000);
}

function stopTicker(): void {
  if (ticker !== null) clearInterval(ticker);
  ticker = null;
}

function stopPoller(): void {
  if (poller !== null) clearInterval(poller);
  poller = null;
}

async function pollNowPlaying(stationId: number): Promise<void> {
  try {
    const base = import.meta.env.BASE_URL.replace(/\/$/, '');
    const response = await fetch(`${base}/api/radio/stations/${stationId}/nowplaying`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) return;
    const body = (await response.json()) as { title: string | null };
    if (state.station?.id !== stationId) return;
    if (body.title !== state.nowPlaying) setState({ ...state, nowPlaying: body.title });
  } catch {
    // Now-playing is decorative; a failed poll leaves the bar as it is.
  }
}

function restartPoller(): void {
  stopPoller();
  const stationId = state.station?.id;
  if (stationId === null || stationId === undefined) return;
  void pollNowPlaying(stationId);
  poller = setInterval(() => void pollNowPlaying(stationId), 5_000);
}

/** Replaces track playback with a saved station (US8#5). */
export function startStation(station: RadioStation): void {
  const live = radioStationToLive(station);
  ensureTicker();
  // Publish first: the player-sync effect must see a live source before the
  // queue is emptied, or it would unload the stream we are about to start.
  setState({ station: live, elapsedMs: 0, nowPlaying: null });
  queueStore.clear();
  loadStream(radioStreamUrl(station.id), { autoplay: true });
  restartPoller();
}

/** Plays a directory result without saving it (US8#2 preview). */
export function previewStation(entry: RadioDirectoryEntry): void {
  ensureTicker();
  setState({
    station: {
      id: null,
      name: entry.name,
      url: entry.url,
      note: null,
      genreTags: entry.genreTags ?? [],
      country: entry.country ?? null,
      codec: entry.codec ?? null,
      bitrateKbps: entry.bitrateKbps ?? null,
    },
    elapsedMs: 0,
    nowPlaying: null,
  });
  queueStore.clear();
  // Through the relay, so a plain-HTTP preview plays from an HTTPS app too.
  loadStream(previewStreamUrl(entry.url), { autoplay: true });
  stopPoller();
}

function previewStreamUrl(url: string): string {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  return `${base}/api/radio/preview/stream?url=${encodeURIComponent(url)}`;
}

/** Reopen: the station is the current item, paused, with its listening time. */
export function restoreLiveStation(station: RadioStation, elapsedMs: number): void {
  ensureTicker();
  setState({ station: radioStationToLive(station), elapsedMs, nowPlaying: null });
  stopPoller();
}

/** Play/pause from a station that is current but not loaded (after reopen). */
export function resumeLive(): void {
  if (state.station === null) return;
  const engine = getEngineSnapshot();
  // After a failed reconnect the element's source is dead: load the relay
  // fresh (which also starts a new round of retries if it fails again).
  if (engine.live && engine.status !== 'idle' && engine.status !== 'error') {
    void play();
  } else {
    const url =
      state.station.id === null ? previewStreamUrl(state.station.url) : radioStreamUrl(state.station.id);
    loadStream(url, { autoplay: true });
  }
  restartPoller();
}

export function toggleLivePlayback(): void {
  if (state.station === null) return;
  if (getEngineSnapshot().status === 'playing') pause();
  else resumeLive();
}

/** Store-only reset; used when a track takes over without stopping new audio. */
export function clearLiveState(): void {
  if (state.station === null) return;
  stopTicker();
  stopPoller();
  state = { station: null, elapsedMs: 0, nowPlaying: null };
  publish();
}

/** Pause and forget the station (deleted, or the owner stopped it). */
export function stopLive(): void {
  pause();
  clearLiveState();
}

export function removeLiveStation(stationId: number): void {
  if (state.station?.id !== stationId) return;
  stopLive();
}

export function updateLiveStation(station: RadioStation): void {
  if (state.station?.id !== station.id) return;
  setState({ ...state, station: radioStationToLive(station) });
}

export function setLiveNowPlaying(title: string | null): void {
  if (state.station === null || state.nowPlaying === title) return;
  setState({ ...state, nowPlaying: title });
}

/** "listening 18:04" — elapsed, never a seek position (ux.md §6). */
export function liveElapsedLabel(elapsedMs: number): string {
  return formatTime(elapsedMs);
}
