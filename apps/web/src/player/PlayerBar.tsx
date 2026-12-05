import { useState } from 'react';
import { MiniPlayer } from './MiniPlayer.tsx';
import { PlayerControls } from './PlayerControls.tsx';
import { PlayerSheet } from './PlayerSheet.tsx';
import { QueuePanel } from './QueuePanel.tsx';

/**
 * The always-visible player bar (FR-043/049, constitution VIII). It is part of
 * the app frame, never of a routed page:
 *
 * - desktop/tablet: full-width bar with all controls and the queue panel;
 * - phone: a mini player just above the bottom navigation, expanding into the
 *   full player sheet.
 *
 * The bar is rendered even with nothing playing, so its position never shifts.
 */
export function PlayerBar() {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);

  return (
    <>
      <footer
        data-testid="player-bar"
        className="shrink-0 border-t border-border bg-surface text-text"
        style={{ height: 'var(--ut-player-bar-height)' }}
      >
        <div className="h-full md:hidden">
          <MiniPlayer onOpen={() => setSheetOpen(true)} />
        </div>
        <div className="hidden h-full items-center px-4 md:flex">
          <PlayerControls variant="bar" onOpenQueue={() => setQueueOpen(true)} />
        </div>
      </footer>

      <PlayerSheet open={sheetOpen} onOpenChange={setSheetOpen} />
      <QueuePanel open={queueOpen} onOpenChange={setQueueOpen} />
    </>
  );
}
