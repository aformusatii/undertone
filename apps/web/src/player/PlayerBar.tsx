import { Pause, Play, Repeat, Shuffle, SkipBack, SkipForward, Volume2, VolumeX } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils.ts';
import {
  formatTime,
  getEngineSnapshot,
  subscribeEngine,
  toggleMute,
  togglePlayback,
} from './audio-engine.ts';
import { queueStore } from './queue.ts';

const ICON_BUTTON =
  'inline-flex size-9 items-center justify-center rounded-md text-text-muted transition-colors hover:bg-selection hover:text-text disabled:pointer-events-none disabled:opacity-40';

const REPEAT_LABEL: Record<string, string> = {
  off: 'Repeat off',
  all: 'Repeat all',
  one: 'Repeat one',
};

/**
 * The always-visible player bar (FR-049, constitution VIII). Text only: no
 * artwork, no visualiser. It is part of the app frame, above the phone bottom
 * navigation, and overlays never cover it.
 */
export function PlayerBar() {
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const engine = useSyncExternalStore(subscribeEngine, getEngineSnapshot, getEngineSnapshot);

  const current = queue.current?.track ?? null;
  const hasTrack = current !== null;
  const totalMs = engine.durationMs > 0 ? engine.durationMs : (current?.durationMs ?? 0);
  const progress = totalMs > 0 ? Math.min(100, Math.max(0, (engine.positionMs / totalMs) * 100)) : 0;
  const playing = engine.status === 'playing';

  return (
    <footer className="flex h-[var(--ut-player-bar-height)] shrink-0 items-center gap-3 border-t border-border bg-surface px-4 text-text">
      {hasTrack ? (
        <>
          <div className="flex shrink-0 items-center gap-0.5">
            <button
              type="button"
              className={ICON_BUTTON}
              aria-label="Previous"
              onClick={() => queueStore.previous()}
            >
              <SkipBack className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label={playing ? 'Pause' : 'Play'}
              onClick={togglePlayback}
              className="inline-flex size-9 items-center justify-center rounded-full bg-text text-background transition-colors hover:opacity-90"
            >
              {playing ? (
                <Pause className="size-4" aria-hidden="true" />
              ) : (
                <Play className="size-4" aria-hidden="true" />
              )}
            </button>
            <button type="button" className={ICON_BUTTON} aria-label="Next" onClick={() => queueStore.next()}>
              <SkipForward className="size-4" aria-hidden="true" />
            </button>
          </div>

          <div className="min-w-0 flex-1 md:flex-none md:min-w-44">
            <div className="truncate text-[13px] font-semibold" data-testid="player-title">
              {current?.title}
            </div>
            <div className="truncate text-xs text-text-muted">{current?.artist ?? 'Unknown artist'}</div>
          </div>

          <div className="hidden flex-1 items-center gap-2.5 text-xs text-text-muted md:flex">
            <span className="w-9 text-right tabular-nums">{formatTime(engine.positionMs)}</span>
            <div
              role="progressbar"
              aria-label="Playback position"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(progress)}
              className="relative h-1 flex-1 rounded-full bg-border"
            >
              <div className="h-1 rounded-full bg-brand" style={{ width: `${progress}%` }} />
            </div>
            <span className="w-9 tabular-nums">{formatTime(totalMs)}</span>
          </div>

          <div className="hidden items-center gap-0.5 md:flex">
            <button
              type="button"
              className={cn(ICON_BUTTON, queue.shuffle && 'text-brand')}
              aria-label={queue.shuffle ? 'Shuffle on' : 'Shuffle off'}
              aria-pressed={queue.shuffle}
              onClick={() => queueStore.toggleShuffle()}
            >
              <Shuffle className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={cn(ICON_BUTTON, queue.repeat !== 'off' && 'text-brand')}
              aria-label={REPEAT_LABEL[queue.repeat]}
              onClick={() => queueStore.cycleRepeat()}
            >
              <Repeat className="size-4" aria-hidden="true" />
            </button>
            <button type="button" className={ICON_BUTTON} aria-label="Mute" onClick={toggleMute}>
              {engine.muted || engine.volume === 0 ? (
                <VolumeX className="size-4" aria-hidden="true" />
              ) : (
                <Volume2 className="size-4" aria-hidden="true" />
              )}
            </button>
            <div className="mx-1 h-1 w-16 rounded-full bg-border" aria-hidden="true">
              <div
                className="h-1 rounded-full bg-text-muted"
                style={{ width: `${Math.round((engine.muted ? 0 : engine.volume) * 100)}%` }}
              />
            </div>
          </div>
        </>
      ) : (
        <>
          <div className="flex shrink-0 items-center gap-0.5">
            <button type="button" className={ICON_BUTTON} aria-label="Previous" disabled>
              <SkipBack className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              aria-label="Play"
              disabled
              className="inline-flex size-9 items-center justify-center rounded-full bg-text text-background opacity-40"
            >
              <Play className="size-4" aria-hidden="true" />
            </button>
            <button type="button" className={ICON_BUTTON} aria-label="Next" disabled>
              <SkipForward className="size-4" aria-hidden="true" />
            </button>
          </div>
          <p className="min-w-0 flex-1 truncate text-[13px] text-text-muted">
            Nothing playing — pick a track
          </p>
        </>
      )}
      {engine.status === 'error' ? (
        <span className="hidden text-xs text-danger md:inline">{engine.error}</span>
      ) : null}
    </footer>
  );
}
