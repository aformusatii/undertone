import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';
import { useSyncExternalStore } from 'react';
import { QueueList } from './QueueList.tsx';
import { queueStore } from './queue.ts';

/**
 * The desktop queue panel (FR-042). It slides in from the right and stops at
 * the top edge of the player bar, so the bar is never covered and stays usable
 * while the queue is open (constitution VIII). Non-modal on purpose.
 */
export function QueuePanel({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay data-slot="dialog-overlay" className="fixed inset-0 z-50 bg-black/10" />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          data-testid="queue-panel"
          className="fixed top-0 right-0 z-50 flex h-[calc(100dvh-var(--ut-player-bar-offset))] w-full max-w-sm flex-col border-l border-border bg-surface outline-none"
        >
          <div className="flex items-center gap-2 border-b border-border px-4 py-3">
            <DialogPrimitive.Title className="flex-1 text-sm font-semibold">
              Queue · {queue.length}
            </DialogPrimitive.Title>
            <button
              type="button"
              aria-label="Clear queue"
              onClick={() => queueStore.clear()}
              disabled={queue.length === 0}
              className="h-8 rounded-md px-2 text-xs text-text-muted hover:bg-selection hover:text-text disabled:opacity-40"
            >
              Clear
            </button>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Close queue"
                className="inline-flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </div>
          <QueueList />
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
