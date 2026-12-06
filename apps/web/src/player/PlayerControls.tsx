import { Pause, Play, Repeat, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils.ts';
import {
  formatTime,
  getEngineSnapshot,
  seek,
  setMuted,
  setVolume,
  subscribeEngine,
  togglePlayback,
} from './audio-engine.ts';
import { getLiveState, liveElapsedLabel, subscribeLive, toggleLivePlayback } from './live-mode.ts';
import { getNotice, subscribeNotice } from './notices.ts';
import { remainingLabel } from './playback-controls.ts';
import { queueStore } from './queue.ts';
import { previousTrack } from './transport.ts';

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
 *
 * When a station is live (US8#5) the same surface shows the station name, a
 * LIVE badge and the stream's current song; previous/next, seeking, shuffle and
 * repeat are disabled because a live stream has no timeline and no queue.
 */
export function PlayerControls({ variant = 'bar', onOpenQueue }: PlayerControlsProps) {
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const engine = useSyncExternalStore(subscribeEngine, getEngineSnapshot, getEngineSnapshot);
  const live = useSyncExternalStore(subscribeLive, getLiveState, getLiveState);
  const noticeMessage = useSyncExternalStore(subscribeNotice, getNotice, getNotice);

  const liveStation = live.station;
  const current = queue.current?.track ?? null;
  const hasTrack = current !== null;
  const hasItem = liveStation !== null || hasTrack;
  const totalMs = engine.durationMs > 0 ? engine.durationMs : (current?.durationMs ?? 0);
  const positionMs = totalMs > 0 ? Math.min(engine.positionMs, totalMs) : engine.positionMs;
  const playing = engine.status === 'playing';
  const seekMax = Math.max(1, Math.round(totalMs / 1000));

  const handlePrevious = () => {
    if (!hasTrack) return;
    previousTrack();
  };

  const transport = liveStation ? (
    <div className="flex shrink-0 items-center gap-0.5">
      <button type="button" className={ICON_BUTTON} aria-label="Previous" disabled>
        <SkipBack className="size-4" aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={playing ? 'Pause' : 'Play'}
        onClick={toggleLivePlayback}
        className={cn(
          'inline-flex items-center justify-center rounded-full bg-text text-background transition-colors hover:opacity-90',
          variant === 'sheet' ? 'size-16' : 'size-9',
        )}
      >
        {playing ? (
          <Pause className={variant === 'sheet' ? 'size-6' : 'size-4'} aria-hidden="true" />
        ) : (
          <Play className={variant === 'sheet' ? 'size-6' : 'size-4'} aria-hidden="true" />
        )}
      </button>
      <button type="button" className={ICON_BUTTON} aria-label="Next" disabled>
        <SkipForward className="size-4" aria-hidden="true" />
      </button>
    </div>
  ) : (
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
      className={cn(ICON_BUTTON, !liveStation && queue.shuffle && 'text-brand')}
      aria-label={!liveStation && queue.shuffle ? 'Shuffle on' : 'Shuffle off'}
      aria-pressed={!liveStation && queue.shuffle}
      disabled={!hasTrack || liveStation !== null}
      onClick={() => queueStore.toggleShuffle()}
    >
      <Shuffle className="size-4" aria-hidden="true" />
    </button>
  );

  const repeatButton = (
    <button
      type="button"
      className={cn(ICON_BUTTON, !liveStation && queue.repeat !== 'off' && 'text-brand')}
      aria-label={liveStation ? 'Repeat off' : (REPEAT_LABEL[queue.repeat] ?? 'Repeat off')}
      disabled={!hasTrack || liveStation !== null}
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
        disabled={!hasItem}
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
        disabled={!hasItem}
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

  const liveElapsed = (
    <div className="flex min-w-0 flex-1 items-center gap-2 text-xs text-text-muted">
      <span data-testid="live-elapsed" className="tabular-nums">
        {liveElapsedLabel(live.elapsedMs)}
      </span>
      <span>listening</span>
      <span className="hidden truncate lg:inline">Seek, shuffle and repeat are off for radio</span>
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

        {liveStation === null ? seekBar : liveElapsed}

        {volume}
      </div>
    );
  }

  if (liveStation !== null) {
    return (
      <div className="flex min-w-0 flex-1 items-center gap-3">
        {transport}

        <div className="min-w-0 flex-none md:w-44">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[13px] font-semibold" data-testid="player-title">
              {liveStation.name}
            </span>
            <span
              data-testid="live-indicator"
              className="shrink-0 rounded bg-brand px-1.5 py-0.5 text-[10px] font-bold tracking-[0.06em] text-brand-text"
            >
              LIVE
            </span>
          </div>
          <div className="truncate text-xs text-text-muted" data-testid="live-now-playing">
            {live.nowPlaying === null ? 'Live radio' : `Now: ${live.nowPlaying}`}
          </div>
        </div>

        <div className="hidden min-w-0 flex-1 sm:flex">{liveElapsed}</div>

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
        {notice}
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
