import { formatTime } from './audio-engine.ts';

/**
 * Pure playback rules shared by the desktop bar and the phone player sheet.
 * Keeping them here means the "previous" behaviour (FR-040, acceptance 8) is
 * unit-tested without a browser.
 */

/** Pressing Previous later than this restarts the current track instead. */
export const PREVIOUS_RESTART_MS = 3_000;

export type PreviousAction = 'restart' | 'previous';

export function previousAction(positionMs: number): PreviousAction {
  return positionMs > PREVIOUS_RESTART_MS ? 'restart' : 'previous';
}

/** `-3:29` — remaining time, as shown next to the seek bar (FR-040). */
export function remainingLabel(durationMs: number, positionMs: number): string {
  const remaining = Math.max(0, durationMs - Math.max(0, positionMs));
  return `-${formatTime(remaining)}`;
}
