import { ChevronDown, ChevronUp, X } from 'lucide-react';
import { useState, useSyncExternalStore } from 'react';
import { cn } from '@/lib/utils.ts';
import { formatTime } from './audio-engine.ts';
import { queueStore } from './queue.ts';

const ROW_BUTTON =
  'inline-flex size-8 shrink-0 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text disabled:pointer-events-none disabled:opacity-30';

/**
 * The editable queue (FR-042, acceptance 5): view, play, drag reorder, remove,
 * clear. Up/down buttons are the keyboard and touch equivalent of dragging.
 */
export function QueueList({ emptyMessage = 'The queue is empty.' }: { emptyMessage?: string }) {
  const queue = useSyncExternalStore(queueStore.subscribe, queueStore.getSnapshot, queueStore.getSnapshot);
  const [draggedUid, setDraggedUid] = useState<string | null>(null);

  if (queue.length === 0) {
    return <p className="px-4 py-6 text-center text-[13px] text-text-muted">{emptyMessage}</p>;
  }

  return (
    <ol className="min-h-0 flex-1 overflow-y-auto" aria-label="Play queue">
      {queue.order.map((entry, index) => {
        const isCurrent = entry.uid === queue.current?.uid;
        return (
          <li
            key={entry.uid}
            data-testid="queue-row"
            aria-current={isCurrent ? 'true' : undefined}
            draggable
            onDragStart={() => setDraggedUid(entry.uid)}
            onDragEnd={() => setDraggedUid(null)}
            onDragOver={(event) => event.preventDefault()}
            onDrop={(event) => {
              event.preventDefault();
              if (draggedUid !== null) queueStore.move(draggedUid, index);
              setDraggedUid(null);
            }}
            className={cn(
              'flex items-center gap-1 border-b border-border px-2 py-1.5',
              isCurrent && 'bg-selection',
            )}
          >
            <button
              type="button"
              aria-label={`Play ${entry.track.title}`}
              onClick={() => queueStore.play(entry.uid)}
              className="min-w-0 flex-1 rounded-md px-2 py-1 text-left hover:bg-selection"
            >
              <span data-testid="queue-title" className="block truncate text-[13px] font-medium">
                {entry.track.title}
              </span>
              <span className="block truncate text-xs text-text-muted">
                {entry.track.artist ?? 'Unknown artist'} · {formatTime(entry.track.durationMs)}
              </span>
            </button>

            <button
              type="button"
              className={ROW_BUTTON}
              aria-label={`Move ${entry.track.title} up`}
              disabled={index === 0}
              onClick={() => queueStore.move(entry.uid, index - 1)}
            >
              <ChevronUp className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={ROW_BUTTON}
              aria-label={`Move ${entry.track.title} down`}
              disabled={index === queue.length - 1}
              onClick={() => queueStore.move(entry.uid, index + 1)}
            >
              <ChevronDown className="size-4" aria-hidden="true" />
            </button>
            <button
              type="button"
              className={ROW_BUTTON}
              aria-label={`Remove ${entry.track.title} from queue`}
              onClick={() => queueStore.remove(entry.uid)}
            >
              <X className="size-4" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ol>
  );
}
