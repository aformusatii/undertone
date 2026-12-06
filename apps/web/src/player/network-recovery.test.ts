import { describe, expect, it } from 'vitest';
import { networkRecoveryStep, type RecoveryState } from './network-recovery.ts';

const idle: RecoveryState = { wasPlaying: false, resumePositionMs: 0 };

describe('network recovery', () => {
  it('pauses on a network loss and remembers the position', () => {
    const step = networkRecoveryStep(idle, { online: false, playing: true, positionMs: 42_500 });
    expect(step.action).toBe('pause');
    expect(step.state).toEqual({ wasPlaying: true, resumePositionMs: 42_500 });
  });

  it('resumes the same position, once, when the network returns', () => {
    const paused = networkRecoveryStep(idle, { online: false, playing: true, positionMs: 42_500 });
    const resumed = networkRecoveryStep(paused.state, {
      online: true,
      playing: false,
      positionMs: 42_500,
    });

    expect(resumed.action).toBe('resume');
    expect(resumed.positionMs).toBe(42_500);
    expect(resumed.state).toEqual(idle);

    // Coming online again must not restart playback twice.
    expect(networkRecoveryStep(resumed.state, { online: true, playing: true, positionMs: 0 }).action).toBe(
      'none',
    );
  });

  it('leaves a track the owner paused alone', () => {
    const step = networkRecoveryStep(idle, { online: false, playing: false, positionMs: 1_000 });
    expect(step.action).toBe('none');
    expect(step.state).toEqual(idle);
    expect(networkRecoveryStep(step.state, { online: true, playing: false, positionMs: 1_000 }).action).toBe(
      'none',
    );
  });
});
