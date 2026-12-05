import { cn } from '@/lib/utils.ts';

export type SelectionBarProps = {
  count: number;
  canRename: boolean;
  onSelectAll: () => void;
  onRename: () => void;
  onMove: () => void;
  onDelete: () => void;
  onClear: () => void;
};

const ACTION =
  'min-h-11 rounded px-1.5 text-[13px] font-medium text-background hover:underline disabled:pointer-events-none disabled:opacity-50 md:min-h-0';

/**
 * The selection toolbar (ux.md §3, main screen design). On phones it is a
 * fixed action bar directly above the player bar (so the bar never moves) and
 * covers the bottom navigation while a selection is active; on desktop it sits
 * above the table.
 */
export function SelectionBar({
  count,
  canRename,
  onSelectAll,
  onRename,
  onMove,
  onDelete,
  onClear,
}: SelectionBarProps) {
  return (
    <div
      data-testid="selection-bar"
      role="toolbar"
      aria-label="Selection actions"
      className={cn(
        'fixed inset-x-0 bottom-0 z-30 flex min-h-14 items-center gap-x-3 gap-y-1 overflow-x-auto bg-text px-3 py-1.5 text-background md:static md:min-h-0 md:flex-wrap md:overflow-visible md:rounded-md',
      )}
    >
      <strong className="font-semibold">{count} selected</strong>
      <button type="button" className={ACTION} onClick={onSelectAll}>
        Select all
      </button>
      <button
        type="button"
        className={cn(ACTION, 'hidden md:inline-flex')}
        disabled
        title="Playlists arrive in a later story"
      >
        Add to playlist
      </button>
      <button type="button" className={ACTION} onClick={onMove}>
        Move to…
      </button>
      {canRename ? (
        <button type="button" className={ACTION} onClick={onRename}>
          Rename
        </button>
      ) : null}
      <button type="button" className={cn(ACTION, 'text-danger')} onClick={onDelete}>
        Delete
      </button>
      <span className="hidden flex-1 md:block" />
      <button
        type="button"
        className={cn(ACTION, 'hidden text-background/70 md:inline-flex')}
        onClick={onClear}
      >
        Clear
      </button>
    </div>
  );
}
