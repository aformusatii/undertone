import { ArrowDown, ArrowUp, Check } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog.tsx';
import { cn } from '@/lib/utils.ts';
import { LIBRARY_COLUMNS, type LibraryColumnId } from '../columns.ts';

/**
 * Column chooser (acceptance 1/2): add, remove and reorder columns. Changes are
 * applied live and stored per device. Reordering is done with labelled arrow
 * buttons rather than drag only, so it is keyboard and screen-reader usable
 * (constitution "Accessibility").
 */
export function ColumnChooser({
  open,
  onOpenChange,
  columns,
  onToggle,
  onMove,
  onReset,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  columns: LibraryColumnId[];
  onToggle: (id: LibraryColumnId, visible: boolean) => void;
  onMove: (id: LibraryColumnId, direction: -1 | 1) => void;
  onReset: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="max-h-[70dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Columns</DialogTitle>
          <DialogDescription>
            Choose what the Library and folder views show. Order and widths are kept on this device.
          </DialogDescription>
        </DialogHeader>

        <ul className="flex flex-col divide-y divide-border rounded-md border border-border">
          {LIBRARY_COLUMNS.map((column) => {
            const visible = columns.includes(column.id);
            const index = columns.indexOf(column.id);
            return (
              <li key={column.id} className="flex min-h-11 items-center gap-2 px-2 py-1">
                <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-[13px]">
                  <input
                    type="checkbox"
                    checked={visible}
                    onChange={(event) => onToggle(column.id, event.target.checked)}
                    className="size-4 accent-(--ut-accent)"
                  />
                  <span className={cn('truncate', !visible && 'text-text-muted')}>{column.label}</span>
                  {visible ? <Check className="size-3 text-brand" aria-hidden="true" /> : null}
                </label>
                {visible ? (
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      aria-label={`Move ${column.label} up`}
                      disabled={index <= 0}
                      onClick={() => onMove(column.id, -1)}
                      className="inline-flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text disabled:opacity-30"
                    >
                      <ArrowUp className="size-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${column.label} down`}
                      disabled={index === columns.length - 1}
                      onClick={() => onMove(column.id, 1)}
                      className="inline-flex size-8 items-center justify-center rounded-md text-text-muted hover:bg-selection hover:text-text disabled:opacity-30"
                    >
                      <ArrowDown className="size-4" aria-hidden="true" />
                    </button>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>

        <DialogFooter>
          <button
            type="button"
            onClick={onReset}
            className="h-9 rounded-md border border-border px-3 text-[13px] hover:bg-selection"
          >
            Reset to defaults
          </button>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="h-9 rounded-md bg-brand px-3 text-[13px] font-medium text-brand-text hover:opacity-90"
          >
            Done
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
