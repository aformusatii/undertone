import { Pause, Play, Repeat, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils.ts';
import {
  formatTime,
  getEngineSnapshot,
  play,
  seek,
  setMuted,
  setVolume,
  subscribeEngine,
  togglePlayback,
} from './audio-engine.ts';
import { getNotice, subscribeNotice } from './notices.ts';
import { previousAction, remainingLabel } from './playback-controls.ts';
import { queueStore } from './queue.ts';

const ICON_BUTTON =
  'inline-flex size-9 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-selection hover:text-text disabled:pointer-events-none disabled:opacity-40';

const REPEAT_LABEL: Record<string, string> = {
  off: 'Repeat off',
  all: 'Repeat all',
  one: 'Repeat one',
};

export type PlayerControlsProps = {
  variant?: 'bar' | 'sheet';
  onOpenQueue?: () => void;
};

/**
 * The playback controls (FR-040): play/pause, next, previous (restart after
 * 3 s), seek, volume, mute, shuffle and repeat off → all → one. Both the
 * desktop bar and the phone sheet render this same set, so behaviour can never
 * diverge between viewports.
 */
export function PlayerControls({ variant = 'bar', onOpenQueue }: PlayerControlsProps) {
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const engine = useSyncExternalStore(subscribeEngine, getEngineSnapshot, getEngineSnapshot);
  const noticeMessage = useSyncExternalStore(subscribeNotice, getNotice, getNotice);

  const current = queue.current?.track ?? null;
  const hasTrack = current !== null;
  const totalMs = engine.durationMs > 0 ? engine.durationMs : (current?.durationMs ?? 0);
  const positionMs = totalMs > 0 ? Math.min(engine.positionMs, totalMs) : engine.positionMs;
  const playing = engine.status === 'playing';
  const seekMax = Math.max(1, Math.round(totalMs / 1000));

  const handlePrevious = () => {
    if (!hasTrack) return;
    if (previousAction(engine.positionMs) === 'restart') {
      seek(0);
      void play();
      return;
    }
    if (!queueStore.previous()) {
      seek(0);
      void play();
    }
  };

  const transport = (
    <div className="flex shrink-0 items-center gap-0.5">
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label="Previous"
        disabled={!hasTrack}
        onClick={handlePrevious}
      >
        <SkipBack className="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={playing ? 'Pause' : 'Play'}
        disabled={!hasTrack}
        onClick={togglePlayback}
        className={cn(
          'inline-flex items-center justify-center rounded-full bg-text text-background transition-colors hover:opacity-90 disabled:opacity-40',
          variant === 'sheet' ? 'size-16' : 'size-9',
        )}
      >
        {playing ? (
          <Pause className={variant === 'sheet' ? 'size-6' : 'size-4'} aria-hidden="true" />
        ) : (
          <Play className={variant === 'sheet' ? 'size-6' : 'size-4'} aria-hidden="true" />
        )}
      </button>
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label="Next"
        disabled={!hasTrack}
        onClick={() => queueStore.next()}
      >
        <SkipForward className="size-4" aria-hidden="true" />
      </button>
    </div>
  );

  const shuffleButton = (
    <button
      type="button"
      className={cn(ICON_BUTTON, queue.shuffle && 'text-brand')}
      aria-label={queue.shuffle ? 'Shuffle on' : 'Shuffle off'}
      aria-pressed={queue.shuffle}
      disabled={!hasTrack}
      onClick={() => queueStore.toggleShuffle()}
    >
      <Shuffle className="size-4" aria-hidden="true" />
    </button>
  );

  const repeatButton = (
    <button
      type="button"
      className={cn(ICON_BUTTON, queue.repeat !== 'off' && 'text-brand')}
      aria-label={REPEAT_LABEL[queue.repeat]}
      disabled={!hasTrack}
      onClick={() => queueStore.cycleRepeat()}
    >
      <Repeat className="size-4" aria-hidden="true" />
    </button>
  );

  const shuffleRepeat = (
    <div className="flex shrink-0 items-center gap-0.5">
      {shuffleButton}
      {repeatButton}
    </div>
  );

  const volume = (
    <div className="flex shrink-0 items-center gap-1">
      <button
        type="button"
        className={ICON_BUTTON}
        aria-label={engine.muted ? 'Unmute' : 'Mute'}
        disabled={!hasTrack}
        onClick={() => setMuted(!engine.muted)}
      >
        {engine.muted || engine.volume === 0 ? (
          <VolumeX className="size-4" aria-hidden="true" />
        ) : (
          <Volume2 className="size-4" aria-hidden="true" />
        )}
      </button>
      <input
        type="range"
        aria-label="Volume"
        min={0}
        max={1}
        step={0.01}
        value={engine.muted ? 0 : engine.volume}
        disabled={!hasTrack}
        onChange={(event) => {
          const value = Number(event.target.value);
          setVolume(value);
          if (value > 0) setMuted(false);
        }}
        className="h-1 w-16 cursor-pointer accent-brand"
      />
    </div>
  );

  const seekBar = (
    <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-text-muted">
      <span className="w-9 text-right tabular-nums">{formatTime(positionMs)}</span>
      <input
        type="range"
        aria-label="Seek"
        min={0}
        max={seekMax}
        step={1}
        value={Math.round(positionMs / 1000)}
        disabled={!hasTrack}
        onChange={(event) => seek(Number(event.target.value) * 1000)}
        className="h-1 min-w-0 flex-1 cursor-pointer accent-brand"
      />
      <span className="w-9 tabular-nums">{remainingLabel(totalMs, positionMs)}</span>
    </div>
  );

  const notice = noticeMessage ? (
    <span data-testid="player-notice" className="hidden max-w-52 truncate text-xs text-danger md:inline">
      {noticeMessage}
    </span>
  ) : null;

  if (variant === 'sheet') {
    return (
      <div className="flex flex-col gap-4 px-5 pb-4">
        {notice}
        <div className="flex items-center justify-between">
          {shuffleButton}
          {transport}
          {repeatButton}
        </div>

        {seekBar}

        {volume}
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      {hasTrack ? (
        <>
          {transport}

          <div className="min-w-0 flex-none md:w-40">
            <div className="truncate text-[13px] font-semibold" data-testid="player-title">
              {current?.title}
            </div>
            <div className="truncate text-xs text-text-muted">{current?.artist ?? 'Unknown artist'}</div>
          </div>

          <div className="hidden min-w-0 flex-1 sm:flex">{seekBar}</div>

          {shuffleRepeat}
          {volume}

          <button
            type="button"
            className="inline-flex h-9 shrink-0 items-center justify-center rounded-md px-2.5 text-[13px] text-text-muted transition-colors hover:bg-selection hover:text-text"
            aria-label="Queue"
            onClick={onOpenQueue}
          >
            Queue
          </button>
        </>
      ) : (
        <>
          {transport}
          <p className="min-w-0 flex-1 truncate text-[13px] text-text-muted">
            Nothing playing — pick a track
          </p>
        </>
      )}
      {notice}
    </div>
  );
}
