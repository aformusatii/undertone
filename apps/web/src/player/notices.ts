/**
 * Short, user-facing player notices (e.g. a skipped, unplayable file). Kept
 * outside the audio engine so the message survives the engine immediately
 * loading the next queued track.
 */

let current: string | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

export function showNotice(message: string, durationMs = 6_000): void {
  current = message;
  if (timer !== null) clearTimeout(timer);
  timer = setTimeout(() => {
    current = null;
    timer = null;
    notify();
  }, durationMs);
  notify();
}

export function clearNotice(): void {
  if (current === null) return;
  current = null;
  if (timer !== null) clearTimeout(timer);
  timer = null;
  notify();
}

export function subscribeNotice(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getNotice(): string | null {
  return current;
}
