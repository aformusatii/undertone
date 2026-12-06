import { toast } from 'sonner';

/**
 * Moves and renames are reversible for 8 seconds (ux.md §3); deletes never are.
 * The toast owns the timer, so the Undo button disappears with it.
 */
export function showUndoToast(message: string, onUndo: () => void | Promise<void>): void {
  toast(message, {
    duration: 8_000,
    action: {
      label: 'Undo',
      onClick: () => {
        void onUndo();
      },
    },
  });
}
