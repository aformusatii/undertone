import { ChevronDown } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useRef, useSyncExternalStore } from 'react';
import { getLiveState, subscribeLive } from './live-mode.ts';
import { PlayerControls } from './PlayerControls.tsx';
import { QueueList } from './QueueList.tsx';
import { queueStore } from './queue.ts';

/**
 * The phone's full player sheet (FR-043, acceptance 10). It slides over the
 * content but stops above the mini player, and collapses back with a downward
 * swipe, its close button, or Escape. The queue is its "Up next" list.
 */
export function PlayerSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const live = useSyncExternalStore(subscribeLive, getLiveState, getLiveState);
  const current = queue.current?.track ?? null;
  const liveStation = live.station;
  const swipeStart = useRef<number | null>(null);

  const folder = current
    ? current.path.includes('/')
      ? current.path.slice(0, current.path.lastIndexOf('/'))
      : 'Music'
    : 'Music';

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogPrimitive.Portal>
        <div data-slot="sheet-overlay" className="pointer-events-none fixed inset-0 z-50 bg-black/10" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-slot="sheet-content"
          data-testid="player-sheet"
          className="fixed inset-x-0 z-50 flex max-h-[80dvh] flex-col rounded-t-xl border border-border bg-surface outline-none"
        >
          <div
            data-testid="player-sheet-header"
            onPointerDown={(event) => {
              swipeStart.current = event.clientY;
              // Keep receiving the pointerup even when the finger has moved
              // outside the header, so a downward swipe can be recognised.
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerUp={(event) => {
              if (swipeStart.current !== null && event.clientY - swipeStart.current > 60) {
                onOpenChange(false);
              }
              swipeStart.current = null;
            }}
            className="flex items-center gap-2 px-5 pt-2 pb-1"
          >
            <span className="flex-1 truncate text-xs text-text-muted">
              {liveStation === null ? `Playing from ${folder}` : 'Playing from Live radio'}
            </span>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Close player"
                className="inline-flex size-11 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
              >
                <ChevronDown className="size-5" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </div>

          <div className="px-5 pb-2">
            <DialogPrimitive.Title className="truncate text-xl font-semibold tracking-tight">
              {liveStation === null ? (current?.title ?? 'Nothing playing') : liveStation.name}
            </DialogPrimitive.Title>
            <p className="truncate text-sm text-text-muted">
              {liveStation === null
                ? [current?.artist, current?.album].filter(Boolean).join(' · ') || 'Unknown artist'
                : `LIVE${live.nowPlaying === null ? '' : ` · Now: ${live.nowPlaying}`}`}
            </p>
          </div>

          <PlayerControls variant="sheet" />

          {liveStation !== null ? (
            <p className="border-t border-border px-4 py-3 text-xs text-text-muted">
              Live radio — no queue. Seek, shuffle and repeat are off.
            </p>
          ) : (
            <>
              <div className="flex items-center gap-2 border-t border-border px-4 py-2">
                <h2 className="flex-1 text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted">
                  Up next · {Math.max(0, queue.length - 1)}
                </h2>
                <button
                  type="button"
                  aria-label="Clear queue"
                  onClick={() => queueStore.clear()}
                  disabled={queue.length === 0}
                  className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-xs text-text-muted hover:bg-selection hover:text-text disabled:opacity-40"
                >
                  Clear
                </button>
              </div>
              <QueueList />
            </>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
