import type { ConflictStrategy } from '@app/shared';

export type ConflictChoice = { strategy: ConflictStrategy; applyToAll: boolean };

export type PendingConflict = {
  message: string;
  /** How many items are still affected, shown in "apply to all" (FR-023). */
  remaining: number;
  resolve: (choice: ConflictChoice | null) => void;
};

/**
 * A name conflict is resolved by an explicit owner choice (replace / keep both
 * / skip). Operations run outside React (drag and drop, the folder tree, the
 * rename dialog), so the question lives in a tiny store: whichever operation
 * hits the conflict waits on a promise that the global ConflictDialog resolves.
 */
let pending: PendingConflict | null = null;
const listeners = new Set<() => void>();

function emit(): void {
  for (const listener of listeners) listener();
}

export function subscribeConflict(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getPendingConflict(): PendingConflict | null {
  return pending;
}

export function requestConflict(message: string, remaining: number): Promise<ConflictChoice | null> {
  // Only one question at a time: an older pending question is answered "skip".
  pending?.resolve(null);

  return new Promise((resolve) => {
    pending = { message, remaining, resolve };
    emit();
  });
}

export function answerConflict(choice: ConflictChoice | null): void {
  const current = pending;
  pending = null;
  emit();
  current?.resolve(choice);
}
