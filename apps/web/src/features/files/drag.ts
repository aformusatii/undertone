import type { DragEvent } from 'react';

export const DRAG_TYPE = 'application/x-undertone-paths';
/** Track ids dragged from a list; a sidebar playlist accepts this to add them. */
export const TRACK_IDS_TYPE = 'application/x-undertone-track-ids';

/** Starts an internal move drag (rows → folder row or folder tree node). */
export function writeDraggedPaths(event: DragEvent, paths: string[], trackIds: number[] = []): void {
  event.dataTransfer.setData(DRAG_TYPE, JSON.stringify(paths));
  event.dataTransfer.setData(TRACK_IDS_TYPE, JSON.stringify([...new Set(trackIds)]));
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

/** Track ids of an internal drag; empty for folders or an OS file drop. */
export function readDraggedTrackIds(event: DragEvent): number[] {
  const raw = event.dataTransfer.getData(TRACK_IDS_TYPE);
  if (raw === '') return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((value): value is number => typeof value === 'number' && Number.isInteger(value))
      : [];
  } catch {
    return [];
  }
}

/** True when `path` is a valid destination for every dragged item. */
export function canDropInto(path: string, paths: string[]): boolean {
  return paths.every((item) => item !== path && !path.startsWith(`${item}/`));
}
