import { describe, expect, it, vi } from 'vitest';
import { createLiveReconnector, LIVE_RECONNECT_DELAYS_MS, shouldReconnectLive } from './live-reconnect.ts';

/**
 * US8 resilience regression: a live station that drops while the owner has not
 * paused it must rejoin automatically a few times, then give up with the
 * existing error state. The timers are injected, so the test is instantaneous.
 */

function harness(delaysMs: readonly number[] = [1_000, 2_000, 4_000]) {
  const pending: Array<{ run: () => void; delayMs: number; cancelled: boolean }> = [];
  const reconnect = vi.fn();
  const giveUp = vi.fn();
  const reconnector = createLiveReconnector({
    reconnect,
    giveUp,
    delaysMs,
    schedule: (run, delayMs) => {
      const timer = { run, delayMs, cancelled: false };
      pending.push(timer);
      return () => {
        timer.cancelled = true;
      };
    },
  });
  /** Fires the oldest live (not cancelled) timer. */
  const tick = () => {
    const timer = pending.find((candidate) => !candidate.cancelled);
    if (!timer) throw new Error('no scheduled reconnect');
    timer.cancelled = true;
    timer.run();
    return timer.delayMs;
  };
  return { reconnector, reconnect, giveUp, pending, tick };
}

describe('shouldReconnectLive', () => {
  it('reconnects a live stream the owner did not pause', () => {
    expect(shouldReconnectLive({ live: true, offline: false, desiredPlaying: true })).toBe(true);
  });

  it('never reconnects a paused station, a track, or while offline', () => {
    expect(shouldReconnectLive({ live: true, offline: false, desiredPlaying: false })).toBe(false);
    expect(shouldReconnectLive({ live: false, offline: false, desiredPlaying: true })).toBe(false);
    // Network loss is handled by the offline/recovery path, not here.
    expect(shouldReconnectLive({ live: true, offline: true, desiredPlaying: true })).toBe(false);
  });
});

describe('live station reconnect', () => {
  it('rejoins with a short backoff after the stream ends', () => {
    const { reconnector, reconnect, tick, pending } = harness();

    reconnector.streamEnded();
    expect(reconnect).not.toHaveBeenCalled();
    expect(pending.map((timer) => timer.delayMs)).toEqual([1_000]);

    expect(tick()).toBe(1_000);
    expect(reconnect).toHaveBeenCalledTimes(1);
    expect(reconnector.attempts()).toBe(1);
  });

  it('treats an end and an error for the same drop as one attempt', () => {
    const { reconnector, reconnect, tick, pending } = harness();

    reconnector.streamEnded();
    reconnector.streamFailed();
    expect(pending).toHaveLength(1);

    tick();
    expect(reconnect).toHaveBeenCalledTimes(1);
  });

  it('retries according to the schedule, then gives up with the error state', () => {
    const { reconnector, reconnect, giveUp, tick, pending } = harness();

    reconnector.streamFailed();
    expect(tick()).toBe(1_000);
    reconnector.streamFailed();
    expect(tick()).toBe(2_000);
    reconnector.streamFailed();
    expect(tick()).toBe(4_000);
    expect(reconnect).toHaveBeenCalledTimes(3);
    expect(giveUp).not.toHaveBeenCalled();

    // The last attempt failed too: stop, and show the existing error.
    reconnector.streamFailed();
    expect(giveUp).toHaveBeenCalledTimes(1);
    expect(pending.filter((timer) => !timer.cancelled)).toHaveLength(0);
    expect(reconnect).toHaveBeenCalledTimes(3);
  });

  it('starts over once playback recovers, or the owner pauses', () => {
    const { reconnector, reconnect, giveUp, tick, pending } = harness([10, 20]);

    reconnector.streamFailed();
    tick();
    reconnector.streamFailed();
    expect(reconnector.attempts()).toBe(2);

    // Pause (or a new station) cancels the pending retry and clears the count.
    reconnector.reset();
    expect(pending.every((timer) => timer.cancelled)).toBe(true);
    expect(reconnector.attempts()).toBe(0);

    reconnector.streamEnded();
    expect(pending.filter((timer) => !timer.cancelled)).toHaveLength(1);
    tick();
    expect(reconnect).toHaveBeenCalledTimes(2);
    expect(giveUp).not.toHaveBeenCalled();
  });

  it('ships a bounded, short backoff', () => {
    expect([...LIVE_RECONNECT_DELAYS_MS]).toEqual([1_000, 2_000, 4_000]);
  });

  it('treats a silent stream (upstream hang) as a drop', () => {
    const { reconnector, reconnect, tick } = harness();

    reconnector.streamStalled();
    tick();
    expect(reconnect).toHaveBeenCalledTimes(1);
  });
});
