import type { PlayEventCreate } from '@app/shared';
import { apiRequest } from '../lib/api-client.ts';
import { type EngineSnapshot, getEngineSnapshot, subscribeEngine } from './audio-engine.ts';
import { loadDeviceState } from './device-state.ts';
import { getLiveState, subscribeLive } from './live-mode.ts';
import { queueStore } from './queue.ts';

/**
 * Playback history recorder (US9#1–#2, FR-090, FR-093).
 *
 * A track play is recorded once it has been listened to for 30 s or half its
 * length, whichever is shorter; a radio session is written when the station
 * stops or is replaced, with its listening duration. Paused time never counts
 * (only deltas while the engine is playing), and a play can never be recorded
 * twice.
 *
 * The pure core takes injected dependencies so the threshold rules are unit
 * tested without a browser. `startPlayRecorder` wires it to the app's single
 * queue, audio element and live-radio state; failures are silent and
 * non-blocking, so a history outage can never interrupt playback.
 */

export const DEFAULT_PLAY_THRESHOLD_MS = 30_000;

/**
 * A single step larger than this is treated as a seek, not listening. Browsers
 * throttle `timeupdate` in the background, so allow a few seconds of drift.
 */
const MAX_PROGRESS_STEP_MS = 5_000;

/** 30 s, or half the track when it is shorter (US9#1, research.md). */
export function playThresholdMs(durationMs: number, thresholdMs: number = DEFAULT_PLAY_THRESHOLD_MS): number {
  const fallback = Number.isFinite(thresholdMs) && thresholdMs > 0 ? thresholdMs : DEFAULT_PLAY_THRESHOLD_MS;
  if (!Number.isFinite(durationMs) || durationMs <= 0) return fallback;
  return Math.min(fallback, durationMs / 2);
}

export type RecorderProgress = {
  playing: boolean;
  positionMs: number;
};

export type PlayRecorderDeps = {
  /** False when the owner switched History recording off in Settings. */
  isEnabled: () => boolean;
  /** FR-047: the per-device name shown in History. */
  getDeviceName: () => string;
  /** Fire-and-forget; errors are the recorder's concern, not the player's. */
  record: (event: PlayEventCreate) => void;
  now?: () => number;
  thresholdMs?: number;
};

export type PlayRecorder = {
  trackStarted: (trackId: number, durationMs: number) => void;
  trackProgress: (progress: RecorderProgress) => void;
  trackStopped: () => void;
  radioStarted: (stationId: number) => void;
  radioProgress: (listenedMsDelta: number) => void;
  radioStopped: () => void;
};

type TrackPlay = {
  trackId: number;
  startedAt: string;
  listenedMs: number;
  thresholdMs: number;
  recorded: boolean;
  lastPositionMs: number;
};

type RadioSession = {
  stationId: number;
  startedAt: string;
  listenedMs: number;
};

export function createPlayRecorder(deps: PlayRecorderDeps): PlayRecorder {
  const now = deps.now ?? (() => Date.now());
  const startedAt = () => new Date(now()).toISOString();
  let track: TrackPlay | null = null;
  let radio: RadioSession | null = null;

  type PendingEvent = Omit<PlayEventCreate, 'deviceName'>;

  function emit(event: PendingEvent): void {
    if (!deps.isEnabled()) return;
    try {
      deps.record({ ...event, deviceName: deps.getDeviceName() });
    } catch {
      // A failed history write must never surface in the player (T131).
    }
  }

  function finishRadio(): void {
    if (radio === null) return;
    const session = radio;
    radio = null;
    if (session.listenedMs <= 0) return;
    emit({
      kind: 'radio',
      stationId: session.stationId,
      startedAt: session.startedAt,
      // A session is a whole number of seconds; any listening at all is ≥1.
      durationSeconds: Math.max(1, Math.round(session.listenedMs / 1_000)),
    });
  }

  return {
    trackStarted(trackId, durationMs) {
      track = {
        trackId,
        startedAt: startedAt(),
        listenedMs: 0,
        thresholdMs: playThresholdMs(durationMs, deps.thresholdMs),
        recorded: false,
        lastPositionMs: 0,
      };
    },

    trackProgress({ playing, positionMs }) {
      if (track === null) return;
      const delta = positionMs - track.lastPositionMs;
      track.lastPositionMs = positionMs;
      if (track.recorded || !playing) return;
      // A backwards jump or an implausible leap is a seek, not listening.
      if (!Number.isFinite(delta) || delta <= 0 || delta > MAX_PROGRESS_STEP_MS) return;

      track.listenedMs += delta;
      if (track.listenedMs < track.thresholdMs) return;

      track.recorded = true;
      emit({ kind: 'track', trackId: track.trackId, startedAt: track.startedAt });
    },

    trackStopped() {
      track = null;
    },

    radioStarted(stationId) {
      if (radio?.stationId === stationId) return;
      finishRadio();
      radio = { stationId, startedAt: startedAt(), listenedMs: 0 };
    },

    radioProgress(listenedMsDelta) {
      if (radio === null || listenedMsDelta <= 0) return;
      radio.listenedMs += listenedMsDelta;
    },

    radioStopped() {
      finishRadio();
    },
  };
}

export type StartPlayRecorderOptions = {
  isEnabled?: () => boolean;
};

/**
 * Connects the recorder to the singleton stores. Mounted once by the app
 * shell, so navigation never resets an in-progress play. Returns a cleanup.
 */
export function startPlayRecorder(options: StartPlayRecorderOptions = {}): () => void {
  const recorder = createPlayRecorder({
    isEnabled: options.isEnabled ?? (() => true),
    getDeviceName: () => loadDeviceState().deviceName,
    record: (event) => {
      void apiRequest<unknown>('/api/history', {
        method: 'POST',
        body: JSON.stringify(event),
      }).catch(() => {
        // Silent by design: playback is never blocked by history (T131).
      });
    },
  });

  const queueSnapshot = queueStore.getSnapshot();
  let lastTrackId = queueSnapshot.current?.track.id ?? null;
  if (queueSnapshot.current !== null) {
    recorder.trackStarted(queueSnapshot.current.track.id, queueSnapshot.current.track.durationMs);
  }

  const unsubscribeQueue = queueStore.subscribe(() => {
    const current = queueStore.getSnapshot().current;
    const nextId = current?.track.id ?? null;
    if (nextId === lastTrackId) return;
    lastTrackId = nextId;
    if (current === null) recorder.trackStopped();
    else recorder.trackStarted(current.track.id, current.track.durationMs);
  });

  // Only deltas while the single audio element is actually playing count; the
  // core also rejects seek-sized jumps (paused time is excluded).
  const unsubscribeEngine = subscribeEngine(() => {
    const snapshot: EngineSnapshot = getEngineSnapshot();
    recorder.trackProgress({
      playing: snapshot.status === 'playing',
      positionMs: snapshot.positionMs,
    });
  });

  const liveSnapshot = getLiveState();
  let liveStationId = liveSnapshot.station?.id ?? null;
  let lastElapsedMs = liveSnapshot.elapsedMs;
  if (liveStationId !== null) recorder.radioStarted(liveStationId);

  const unsubscribeLive = subscribeLive(() => {
    const state = getLiveState();
    const nextId = state.station?.id ?? null;
    if (nextId !== liveStationId) {
      if (nextId === null) recorder.radioStopped();
      else recorder.radioStarted(nextId);
      liveStationId = nextId;
      lastElapsedMs = state.elapsedMs;
      return;
    }
    const delta = state.elapsedMs - lastElapsedMs;
    lastElapsedMs = state.elapsedMs;
    if (delta > 0) recorder.radioProgress(delta);
  });

  return () => {
    unsubscribeQueue();
    unsubscribeEngine();
    unsubscribeLive();
    recorder.trackStopped();
  };
}
