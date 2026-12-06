import { X } from 'lucide-react';
import { Dialog as DialogPrimitive } from 'radix-ui';

/**
 * The shortcut help overlay (ux.md §4). It renders above the content but below
 * the player bar: the shared overlay CSS stops at the bar's top edge, so
 * play/pause stays reachable while the help is open (constitution VIII).
 */

const GROUPS: { title: string; rows: { keys: string; description: string }[] }[] = [
  {
    title: 'Playback',
    rows: [
      { keys: 'Space', description: 'Play / pause' },
      { keys: '← / →', description: 'Seek back / forward 10 s' },
      { keys: 'Ctrl/Cmd + ← / →', description: 'Previous / next track' },
      { keys: 'Ctrl/Cmd + ↑ / ↓', description: 'Volume up / down' },
      { keys: 'M', description: 'Mute / unmute' },
      { keys: 'S', description: 'Toggle shuffle' },
      { keys: 'R', description: 'Cycle repeat off → all → one' },
    ],
  },
  {
    title: 'Navigation',
    rows: [
      { keys: '/ or Ctrl/Cmd + K', description: 'Focus search' },
      { keys: 'Backspace / Alt + ↑', description: 'Go to the parent folder' },
      { keys: 'Q', description: 'Open / close the queue' },
      { keys: '?', description: 'Show this help' },
    ],
  },
];

export function ShortcutHelp({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange} modal={false}>
      <DialogPrimitive.Portal>
        <div data-slot="dialog-overlay" className="pointer-events-none fixed inset-0 z-50 bg-black/20" />
        <DialogPrimitive.Content
          data-testid="shortcut-help"
          aria-describedby={undefined}
          onFocusOutside={(event) => event.preventDefault()}
          onInteractOutside={(event) => {
            if ((event.target as Element | null)?.closest?.('[data-testid="player-bar"]')) {
              event.preventDefault();
            }
          }}
          className="fixed inset-x-4 top-4 z-50 mx-auto max-h-[calc(100dvh-var(--ut-player-bar-offset)-2rem)] w-auto max-w-lg overflow-y-auto rounded-lg border border-border bg-surface p-5 shadow-lg outline-none"
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <DialogPrimitive.Title className="text-sm font-semibold">
                Keyboard shortcuts
              </DialogPrimitive.Title>
              <p className="mt-1 text-xs text-text-muted">
                Desktop only. Playback keeps running while this is open.
              </p>
            </div>
            <DialogPrimitive.Close asChild>
              <button
                type="button"
                aria-label="Close shortcuts"
                className="inline-flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </DialogPrimitive.Close>
          </div>

          {GROUPS.map((group) => (
            <section key={group.title} aria-label={group.title} className="mt-4">
              <h3 className="text-[11px] font-semibold uppercase tracking-[0.04em] text-text-muted">
                {group.title}
              </h3>
              <dl className="mt-1.5 divide-y divide-border">
                {group.rows.map((row) => (
                  <div key={row.keys} className="flex items-baseline gap-3 py-1.5 text-[13px]">
                    <dt className="w-44 shrink-0">
                      <kbd className="rounded border border-border bg-background px-1.5 py-0.5 font-sans text-[11px]">
                        {row.keys}
                      </kbd>
                    </dt>
                    <dd className="min-w-0 flex-1 text-text-muted">{row.description}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
