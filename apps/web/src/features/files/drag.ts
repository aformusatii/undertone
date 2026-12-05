import type { DragEvent } from 'react';

export const DRAG_TYPE = 'application/x-undertone-paths';

/** Starts an internal move drag (rows → folder row or folder tree node). */
export function writeDraggedPaths(event: DragEvent, paths: string[]): void {
  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(paths));
  event.dataTransfer.effectAllowed = 'move';
}

export function readDraggedPaths(event: DragEvent): string[] {
  const raw = event.dataTransfer.getData(DRAG_TYPE);
  if (raw === '') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((value): value is string => typeof value === 'string') : [];
  } catch {
    return [];
  }
}

/** True when `path` is a valid destination for every dragged item. */
export function canDropInto(path: string, paths: string[]): boolean {
  return paths.every((item) => item !== path && !path.startsWith(`${item}/`));
}
