/**
 * One Add-to-playlist dialog for the whole app (US6 acceptance 1).
 *
 * Track rows, selections, folders and search results live in different
 * features. They all open the same dialog through this tiny store, mounted
 * once in the app shell, so the menu behaviour ("New playlist…", filter,
 * duplicates, >100 confirmation) is identical everywhere.
 */
export type AddToPlaylistTarget = {
  /** Track ids to add, in the order the owner selected them. */
  trackIds: number[];
  /** What the owner acted on, for the dialog sentence ("1 track", "folder X"). */
  label: string;
};

let target: AddToPlaylistTarget | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function requestAddToPlaylist(next: AddToPlaylistTarget): void {
  target = next;
  emit();
}

export function closeAddToPlaylist(): void {
  target = null;
  emit();
}

export function getAddToPlaylistTarget(): AddToPlaylistTarget | null {
  return target;
}

export function subscribeAddToPlaylist(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
