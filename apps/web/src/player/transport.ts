/**
 * Playback actions shared by the player controls, the OS media controls and
 * the keyboard shortcuts. One implementation, so the three surfaces can never
 * disagree (e.g. "Previous restarts after 3 s", acceptance 8 of US1).
 */

import { getEngineSnapshot, pause, play, seek } from './audio-engine.ts';
import { previousAction } from './playback-controls.ts';
import { queueStore } from './queue.ts';

export function previousTrack(): void {
  if (queueStore.getSnapshot().current === null) return;
  if (previousAction(getEngineSnapshot().positionMs) === 'restart') {
    seek(0);
    void play();
    return;
  }
  if (!queueStore.previous()) {
    seek(0);
    void play();
  }
}

export function nextTrack(): void {
  queueStore.next();
}

/** OS "stop": pause and return to the start; the queue is kept. */
export function stopPlayback(): void {
  pause();
  seek(0);
}
