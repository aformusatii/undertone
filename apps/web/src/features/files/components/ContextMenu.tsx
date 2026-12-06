import { Fragment, useEffect, useRef } from 'react';
import { cn } from '@/lib/utils.ts';

export type ContextMenuItem = {
  label: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  separatorBefore?: boolean;
};

export type MenuPosition = { x: number; y: number };

/**
 * One menu for right-click (desktop) and long-press (phone), so both open the
 * same items in the same order (FR-026, ux.md §3). It is positioned at the
 * pointer and clamped to the viewport above the player bar.
 */
export function ContextMenu({
  position,
  items,
  onClose,
}: {
  position: MenuPosition;
  items: ContextMenuItem[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!ref.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    // No `contextmenu` listener here: this menu mounts from a contextmenu
    // event, and a listener added during that event's own dispatch would close
    // it immediately. A second right-click starts with pointerdown, which
    // closes this one before the new menu opens.
    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onClose);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onClose);
    };
  }, [onClose]);

  const width = 232;
  const height = 360;
  const left = Math.max(8, Math.min(position.x, window.innerWidth - width - 8));
  const top = Math.max(8, Math.min(position.y, window.innerHeight - height - 8));

  return (
    <div
      ref={ref}
      role="menu"
      aria-label="File actions"
      data-testid="context-menu"
      className="fixed z-50 w-58 rounded-lg border border-border bg-surface p-1 text-text shadow-lg"
      style={{ left, top, width }}
    >
      {items.map((item) => (
        <Fragment key={item.label}>
          {item.separatorBefore ? <div className="my-1 h-px bg-border" /> : null}
          <button
            type="button"
            role="menuitem"
            disabled={item.disabled}
            onClick={() => {
              onClose();
              item.onSelect();
            }}
            className={cn(
              'flex w-full items-center justify-between rounded px-2 py-1.5 text-left text-[13px] outline-none hover:bg-selection disabled:pointer-events-none disabled:opacity-45',
              item.danger && 'text-danger',
            )}
          >
            {item.label}
          </button>
        </Fragment>
      ))}
    </div>
  );
}
