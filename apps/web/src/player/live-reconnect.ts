/**
 * Live-radio resilience (US8#5–#7, FR-085).
 *
 * A live stream has no end: if the element reports `ended` or `error` while the
 * owner has not paused it, the station dropped (upstream restart, network
 * blip, relay restart). The player then rejoins the same station — the relay
 * URL, so the server fetches a fresh upstream — after a short backoff, a few
 * times. Only when every attempt fails does the bar show the existing
 * "station unavailable" state (no infinite retry loop).
 *
 * The policy is a pure, injectable step so it is unit-tested without a browser;
 * `audio-engine.ts` wires it to the one <audio> element and its timer.
 */

export const LIVE_RECONNECT_DELAYS_MS = [1_000, 2_000, 4_000] as const;

/** Should a stream event turn into a reconnect attempt? */
export function shouldReconnectLive(snapshot: {
  /** The element plays a radio relay, not a track. */
  live: boolean;
  /** The browser is offline; the network-recovery path owns that case. */
  offline: boolean;
  /** The owner has not paused the station. */
  desiredPlaying: boolean;
}): boolean {
  return snapshot.live && !snapshot.offline && snapshot.desiredPlaying;
}

export type LiveReconnectDeps = {
  /** Load the same station again and start playing it. */
  reconnect: () => void;
  /** Every attempt failed: show the existing error state. */
  giveUp: () => void;
  /** Backoff schedule; the length is the number of attempts. */
  delaysMs?: readonly number[];
  /** Injectable timer, so tests stay fast. */
  schedule?: (run: () => void, delayMs: number) => () => void;
};

export type LiveReconnector = {
  /** The stream stopped on its own while the station should be playing. */
  streamEnded: () => void;
  /** The element failed while the station should be playing. */
  streamFailed: () => void;
  /** The stream went silent without an error (upstream hang). */
  streamStalled: () => void;
  /** Playback succeeded or the owner chose a station/paused: start over. */
  reset: () => void;
  /** Attempts made since the last reset (diagnostics/tests). */
  attempts: () => number;
};

const defaultSchedule = (run: () => void, delayMs: number): (() => void) => {
  const id = setTimeout(run, delayMs);
  return () => clearTimeout(id);
};

export function createLiveReconnector(deps: LiveReconnectDeps): LiveReconnector {
  const delays = deps.delaysMs ?? LIVE_RECONNECT_DELAYS_MS;
  const schedule = deps.schedule ?? defaultSchedule;

  let attempts = 0;
  let cancelPending: (() => void) | null = null;

  const attempt = (): void => {
    // One drop is one retry: `ended` and `error` can both fire for the same
    // connection, and a reconnect in flight must not be queued twice.
    if (cancelPending !== null) return;

    if (attempts >= delays.length) {
      deps.giveUp();
      return;
    }

    const delay = delays[attempts] ?? 0;
    attempts += 1;
    cancelPending = schedule(() => {
      cancelPending = null;
      deps.reconnect();
    }, delay);
  };

  return {
    streamEnded: attempt,
    streamFailed: attempt,
    streamStalled: attempt,
    reset() {
      cancelPending?.();
      cancelPending = null;
      attempts = 0;
    },
    attempts: () => attempts,
  };
}
