import { describe, expect, it } from 'vitest';
import { PREVIOUS_RESTART_MS, previousAction, remainingLabel } from './playback-controls.ts';

describe('previous control', () => {
  it('restarts the track after the 3 second threshold', () => {
    expect(previousAction(0)).toBe('previous');
    expect(previousAction(PREVIOUS_RESTART_MS)).toBe('previous');
    expect(previousAction(PREVIOUS_RESTART_MS + 1)).toBe('restart');
    expect(previousAction(12_000)).toBe('restart');
  });
});

describe('remaining time', () => {
  it('shows the time left as a negative value', () => {
    expect(remainingLabel(360_000, 151_000)).toBe('-3:29');
    expect(remainingLabel(200_000, 0)).toBe('-3:20');
    expect(remainingLabel(200_000, 250_000)).toBe('-0:00');
    expect(remainingLabel(0, 0)).toBe('-0:00');
  });
});
