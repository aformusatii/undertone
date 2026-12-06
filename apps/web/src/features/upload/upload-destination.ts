/**
 * The folder the top-bar upload buttons should target. The Files page owns the
 * current folder (it is in the URL); the app shell's mobile header does not, so
 * the page publishes it here. Defaults to the music root on other screens.
 */
let destination = '';
const listeners = new Set<() => void>();

export function setUploadDestination(path: string): void {
  if (destination === path) return;
  destination = path;
  for (const listener of listeners) listener();
}

export function getUploadDestination(): string {
  return destination;
}

export function subscribeUploadDestination(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
