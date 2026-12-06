import type { PlayEventCreate } from '@app/shared';
import { describe, expect, it } from 'vitest';
import {
  createPlayRecorder,
  DEFAULT_PLAY_THRESHOLD_MS,
  type PlayRecorderDeps,
  playThresholdMs,
} from './play-recorder.ts';

/**
 * US9 acceptance 1–2 and FR-090: a track play is recorded after 30 s or half
 * its length, whichever is shorter; a radio session is written when the
 * station stops. Nothing is recorded twice for one play, paused time never
 * counts, and the device name travels with every entry (FR-047).
 */

const START = Date.parse('2026-12-05T10:00:00.000Z');

function setup(overrides: Partial<PlayRecorderDeps> = {}) {
  const events: PlayEventCreate[] = [];
  const recorder = createPlayRecorder({
    isEnabled: () => true,
    getDeviceName: () => 'Work desktop',
    record: (event) => events.push(event),
    now: () => START,
    ...overrides,
  });
  return { recorder, events };
}

/** Advances a track's timeline in realistic ~1 s steps. */
function listen(recorder: ReturnType<typeof setup>['recorder'], fromMs: number, toMs: number): void {
  for (let position = fromMs; position <= toMs; position += 1_000) {
    recorder.trackProgress({ playing: true, positionMs: position });
  }
}

describe('playThresholdMs', () => {
  it('is the shorter of 30 s and half the track', () => {
    expect(DEFAULT_PLAY_THRESHOLD_MS).toBe(30_000);
    expect(playThresholdMs(600_000)).toBe(30_000);
    expect(playThresholdMs(40_000)).toBe(20_000);
    expect(playThresholdMs(10_000)).toBe(5_000);
  });

  it('falls back to 30 s when the duration is unknown', () => {
    expect(playThresholdMs(0)).toBe(30_000);
    expect(playThresholdMs(Number.NaN)).toBe(30_000);
  });
});

describe('track plays', () => {
  it('records once at ≥30 s with the device name and the start time', () => {
    const { recorder, events } = setup();
    recorder.trackStarted(7, 600_000);

    listen(recorder, 1_000, 29_000);
    expect(events).toHaveLength(0);

    listen(recorder, 30_000, 31_000);
    expect(events).toHaveLength(1);
    expect(events[0]).toEqual({
      kind: 'track',
      trackId: 7,
      deviceName: 'Work desktop',
      startedAt: '2026-12-05T10:00:00.000Z',
    });

    // The same play never records twice, however long it keeps playing.
    listen(recorder, 32_000, 600_000);
    expect(events).toHaveLength(1);
  });

  it('records at half the length for a short track (whichever comes first)', () => {
    const { recorder, events } = setup();
    recorder.trackStarted(9, 40_000);

    listen(recorder, 1_000, 19_000);
    expect(events).toHaveLength(0);
    listen(recorder, 20_000, 20_000);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'track', trackId: 9 });
  });

  it('excludes paused time from the threshold', () => {
    const { recorder, events } = setup();
    recorder.trackStarted(3, 600_000);

    listen(recorder, 1_000, 5_000); // 5 s listened
    // The owner pauses, seeks far ahead and listens for one more second.
    recorder.trackProgress({ playing: false, positionMs: 50_000 });
    recorder.trackProgress({ playing: true, positionMs: 51_000 });

    // 6 s listened is nowhere near 30 s.
    expect(events).toHaveLength(0);
  });

  it('resets on a track change and never records the abandoned play', () => {
    const { recorder, events } = setup();
    recorder.trackStarted(1, 40_000);
    listen(recorder, 1_000, 10_000);

    recorder.trackStarted(2, 40_000);
    listen(recorder, 1_000, 10_000);
    expect(events).toHaveLength(0);

    listen(recorder, 11_000, 20_000);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ kind: 'track', trackId: 2 });
  });

  it('does not record when recording is switched off', () => {
    const { recorder, events } = setup({ isEnabled: () => false });
    recorder.trackStarted(4, 10_000);
    listen(recorder, 1_000, 6_000);
    expect(events).toHaveLength(0);
  });

  it('keeps failures silent and never throws', () => {
    const { recorder } = setup({
      record: () => {
        throw new Error('offline');
      },
    });
    recorder.trackStarted(5, 10_000);
    expect(() => listen(recorder, 1_000, 6_000)).not.toThrow();
  });
});

describe('radio sessions', () => {
  it('writes one session with its duration when the station stops', () => {
    const { recorder, events } = setup();
    recorder.radioStarted(12);
    recorder.radioProgress(31_000);
    recorder.radioStopped();

    expect(events).toEqual([
      {
        kind: 'radio',
        stationId: 12,
        deviceName: 'Work desktop',
        startedAt: '2026-12-05T10:00:00.000Z',
        durationSeconds: 31,
      },
    ]);

    recorder.radioStopped();
    expect(events).toHaveLength(1);
  });

  it('writes the previous station when the owner switches station', () => {
    const { recorder, events } = setup();
    recorder.radioStarted(3);
    recorder.radioProgress(5_000);
    recorder.radioStarted(4);
    recorder.radioProgress(2_000);
    recorder.radioStopped();

    expect(events.map((event) => [event.kind, event.stationId, event.durationSeconds])).toEqual([
      ['radio', 3, 5],
      ['radio', 4, 2],
    ]);
  });

  it('records nothing for a session with no listening time', () => {
    const { recorder, events } = setup();
    recorder.radioStarted(6);
    recorder.radioStopped();
    expect(events).toHaveLength(0);
  });
});
