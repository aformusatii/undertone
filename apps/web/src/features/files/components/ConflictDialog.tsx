import { useEffect, useState, useSyncExternalStore } from 'react';
import { Button } from '@/components/ui/button.tsx';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import {
  answerConflict,
  getPendingConflict,
  type PendingConflict,
  subscribeConflict,
} from '../conflict-store.ts';

/**
 * The one conflict question (FR-023, ux.md §5): Replace · Keep both · Skip,
 * plus "Do this for all remaining conflicts (n)" for bulk moves. It is mounted
 * by the app shell because conflicts can come from the table, the folder tree
 * or a dialog; it stops above the player bar like every overlay.
 */
export function ConflictDialog() {
  const pending = useSyncExternalStore(subscribeConflict, getPendingConflict, getPendingConflict);
  const [applyToAll, setApplyToAll] = useState(false);

  useEffect(() => {
    if (pending) setApplyToAll(false);
  }, [pending]);

  if (!pending) return null;
  return (
    <ConflictDialogContent
      key={pending.message}
      pending={pending}
      applyToAll={applyToAll}
      onApplyToAllChange={setApplyToAll}
    />
  );
}

function ConflictDialogContent({
  pending,
  applyToAll,
  onApplyToAllChange,
}: {
  pending: PendingConflict;
  applyToAll: boolean;
  onApplyToAllChange: (value: boolean) => void;
}) {
  return (
    <Dialog open modal onOpenChange={(open) => (open ? undefined : answerConflict(null))}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Name conflict</DialogTitle>
          <DialogDescription>{pending.message}</DialogDescription>
        </DialogHeader>

        <label className="flex items-center gap-2 text-[13px]">
          <input
            type="checkbox"
            className="size-4 accent-(--ut-accent)"
            checked={applyToAll}
            onChange={(event) => onApplyToAllChange(event.target.checked)}
          />
          Do this for all remaining conflicts ({pending.remaining})
        </label>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => answerConflict({ strategy: 'skip', applyToAll })}
          >
            Skip
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => answerConflict({ strategy: 'keepBoth', applyToAll })}
          >
            Keep both
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={() => answerConflict({ strategy: 'replace', applyToAll })}
          >
            Replace
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
