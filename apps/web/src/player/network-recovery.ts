/**
 * Network-loss resilience (FR-048, US2 acceptance 6). Audio is streamed, so a
 * dropped connection ends the media request; the player then pauses with a
 * notice, remembers the position, and resumes the same entry from that position
 * when the connection returns. The queue and its order are never rebuilt.
 *
 * The decision is a pure step so it is unit-tested; the wiring lives in
 * `use-player-sync.ts`.
 */

export type RecoveryState = {
  /** True when the network loss interrupted playback (not a user pause). */
  wasPlaying: boolean;
  resumePositionMs: number;
};

export type NetworkSnapshot = {
  online: boolean;
  playing: boolean;
  positionMs: number;
};

export type RecoveryStep = {
  action: 'pause' | 'resume' | 'none';
  state: RecoveryState;
  /** Position to resume from, for `action: 'resume'`. */
  positionMs?: number;
};

export const OFFLINE_PAUSE_NOTICE = 'Connection lost. Playback paused until you are back online.';
export const BACK_ONLINE_NOTICE = 'Back online. Resuming where you stopped.';

const IDLE: RecoveryState = { wasPlaying: false, resumePositionMs: 0 };

export function networkRecoveryStep(state: RecoveryState, snapshot: NetworkSnapshot): RecoveryStep {
  if (!snapshot.online) {
    if (!snapshot.playing) return { action: 'none', state };
    return {
      action: 'pause',
      state: { wasPlaying: true, resumePositionMs: snapshot.positionMs },
    };
  }

  if (!state.wasPlaying) return { action: 'none', state };

  return { action: 'resume', state: IDLE, positionMs: state.resumePositionMs };
}
