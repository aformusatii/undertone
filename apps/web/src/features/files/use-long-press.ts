import { type MouseEvent, type PointerEvent, useCallback, useRef } from 'react';

export type Point = { x: number; y: number };

type LongPressHandlers = {
  onPointerDown: (event: PointerEvent) => void;
  onPointerUp: () => void;
  onPointerMove: (event: PointerEvent) => void;
  onPointerCancel: () => void;
  onContextMenu: (event: MouseEvent) => void;
  /** True once after a long press, so the following click is ignored. */
  consumeLongPress: () => boolean;
};

/**
 * Long-press (phone) and right-click (desktop) both open the same context menu
 * (spec US3#9, ux.md §3). A moved finger cancels the press; the click that
 * follows a long press is swallowed so it cannot also play or navigate.
 */
export function useLongPress(onLongPress: (point: Point) => void, delayMs = 500): LongPressHandlers {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const origin = useRef<Point | null>(null);
  const fired = useRef(false);

  const cancel = useCallback(() => {
    if (timer.current !== null) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    origin.current = null;
  }, []);

  const onPointerDown = useCallback(
    (event: PointerEvent) => {
      if (event.pointerType === 'mouse') return;
      fired.current = false;
      const point = { x: event.clientX, y: event.clientY };
      origin.current = point;
      timer.current = setTimeout(() => {
        timer.current = null;
        fired.current = true;
        onLongPress(point);
      }, delayMs);
    },
    [delayMs, onLongPress],
  );

  const onPointerMove = useCallback(
    (event: PointerEvent) => {
      const start = origin.current;
      if (!start) return;
      if (Math.abs(event.clientX - start.x) > 10 || Math.abs(event.clientY - start.y) > 10) cancel();
    },
    [cancel],
  );

  const onContextMenu = useCallback(
    (event: MouseEvent) => {
      event.preventDefault();
      fired.current = true;
      onLongPress({ x: event.clientX, y: event.clientY });
    },
    [onLongPress],
  );

  const consumeLongPress = useCallback(() => {
    if (!fired.current) return false;
    fired.current = false;
    return true;
  }, []);

  return {
    onPointerDown,
    onPointerUp: cancel,
    onPointerMove,
    onPointerCancel: cancel,
    onContextMenu,
    consumeLongPress,
  };
}
