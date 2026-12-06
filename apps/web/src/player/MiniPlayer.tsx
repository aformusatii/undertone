import { Pause, Play, SkipForward } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { getEngineSnapshot, subscribeEngine, togglePlayback } from './audio-engine.ts';
import { getLiveState, subscribeLive, toggleLivePlayback } from './live-mode.ts';
import { getNotice, subscribeNotice } from './notices.ts';
import { queueStore } from './queue.ts';

const MINI_BUTTON =
  'inline-flex size-11 shrink-0 items-center justify-center rounded-md text-text-muted disabled:opacity-40';

/**
 * The phone mini player (FR-043, acceptance 10). It sits in the app frame just
 * above the bottom navigation, on every screen and in selection mode, and
 * expands into the full player sheet. Text only: title, artist, thin progress.
 *
 * For a live station it shows `Station` + LIVE, the stream's current song, and
 * disables "next" because there is no queue (US8#5).
 */
export function MiniPlayer({ onOpen }: { onOpen: () => void }) {
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const engine = useSyncExternalStore(subscribeEngine, getEngineSnapshot, getEngineSnapshot);
  const live = useSyncExternalStore(subscribeLive, getLiveState, getLiveState);
  const notice = useSyncExternalStore(subscribeNotice, getNotice, getNotice);

  const liveStation = live.station;
  const current = queue.current?.track ?? null;
  const totalMs = engine.durationMs > 0 ? engine.durationMs : (current?.durationMs ?? 0);
  const progress =
    liveStation !== null
      ? 100
      : totalMs > 0
        ? Math.min(100, Math.max(0, (engine.positionMs / totalMs) * 100))
        : 0;
  const playing = engine.status === 'playing';

  if (liveStation !== null) {
    return (
      <div data-testid="mini-player" className="relative flex h-full w-full items-center gap-1 px-3">
        <div className="absolute inset-x-0 top-0 h-0.5 bg-border" aria-hidden="true">
          <div className="h-0.5 bg-brand" style={{ width: `${progress}%` }} />
        </div>

        <button
          type="button"
          aria-label="Open player"
          onClick={onOpen}
          className="min-w-0 flex-1 rounded-md py-1 text-left"
        >
          <span className="flex min-w-0 items-center gap-2">
            <span className="truncate text-sm font-semibold" data-testid="player-title">
              {liveStation.name}
            </span>
            <span
              data-testid="live-indicator"
              className="shrink-0 rounded bg-brand px-1 py-0.5 text-[9px] font-bold tracking-[0.06em] text-brand-text"
            >
              LIVE
            </span>
          </span>
          <span className="block truncate text-xs text-text-muted" data-testid="live-now-playing">
            {notice ? (
              <span data-testid="player-notice" className="text-danger">
                {notice}
              </span>
            ) : live.nowPlaying === null ? (
              'Live radio'
            ) : (
              `Now: ${live.nowPlaying}`
            )}
          </span>
        </button>

        <button
          type="button"
          className={MINI_BUTTON}
          aria-label={playing ? 'Pause' : 'Play'}
          onClick={toggleLivePlayback}
        >
          {playing ? (
            <Pause className="size-5" aria-hidden="true" />
          ) : (
            <Play className="size-5" aria-hidden="true" />
          )}
        </button>
        <button type="button" className={MINI_BUTTON} aria-label="Next" disabled>
          <SkipForward className="size-5" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div data-testid="mini-player" className="relative flex h-full w-full items-center gap-1 px-3">
      <div className="absolute inset-x-0 top-0 h-0.5 bg-border" aria-hidden="true">
        <div className="h-0.5 bg-brand" style={{ width: `${progress}%` }} />
      </div>

      {current ? (
        <>
          <button
            type="button"
            aria-label="Open player"
            onClick={onOpen}
            className="min-w-0 flex-1 rounded-md py-1 text-left"
          >
            <span className="block truncate text-sm font-semibold" data-testid="player-title">
              {current.title}
            </span>
            <span className="block truncate text-xs text-text-muted">
              {notice ? (
                <span data-testid="player-notice" className="text-danger">
                  {notice}
                </span>
              ) : (
                (current.artist ?? 'Unknown artist')
              )}
            </span>
          </button>

          <button
            type="button"
            className={MINI_BUTTON}
            aria-label={playing ? 'Pause' : 'Play'}
            onClick={togglePlayback}
          >
            {playing ? (
              <Pause className="size-5" aria-hidden="true" />
            ) : (
              <Play className="size-5" aria-hidden="true" />
            )}
          </button>
          <button type="button" className={MINI_BUTTON} aria-label="Next" onClick={() => queueStore.next()}>
            <SkipForward className="size-5" aria-hidden="true" />
          </button>
        </>
      ) : (
        <button
          type="button"
          aria-label="Open player"
          disabled
          className="min-w-0 flex-1 truncate text-left text-[13px] text-text-muted"
        >
          Nothing playing — pick a track
        </button>
      )}
    </div>
  );
}
