import type { BulkItem, BulkResult, ConflictStrategy, DeletePreview, OperationResult } from '@app/shared';
import { toast } from 'sonner';
import { ApiError, apiRequest } from '@/lib/api-client.ts';
import { queryClient } from '@/lib/query-client.ts';
import { getPendingConflict, requestConflict } from './conflict-store.ts';
import { showUndoToast } from './use-undo.ts';

/**
 * File operations from the browser (US3). Every mutation is a real request to
 * the API, which does the file work; the index is reconciled server-side. Here
 * we add the two things the owner sees: a conflict question (FR-023) and a
 * refresh of the folder/library views. Bulk results stay per item (FR-025).
 */

export function parentFolder(path: string): string {
  const index = path.lastIndexOf('/');
  return index === -1 ? '' : path.slice(0, index);
}

export function baseName(path: string): string {
  const index = path.lastIndexOf('/');
  return index === -1 ? path : path.slice(index + 1);
}

async function refreshViews(): Promise<void> {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ['files'] }),
    queryClient.invalidateQueries({ queryKey: ['library'] }),
  ]);
}

function messageOf(error: unknown): string {
  return error instanceof ApiError ? error.message : 'The operation failed.';
}

async function askConflict(error: ApiError, remaining: number): Promise<ConflictStrategy | null> {
  const choice = await requestConflict(error.message, remaining);
  return choice?.strategy ?? null;
}

export async function createFolderRequest(parent: string, name: string): Promise<{ path: string }> {
  const created = await apiRequest<{ path: string }>('/api/files/folders', {
    method: 'POST',
    body: JSON.stringify({ path: parent, name }),
  });
  await refreshViews();
  return created;
}

export async function renameFile(
  path: string,
  newName: string,
): Promise<{ result: OperationResult; finalPath: string } | null> {
  for (;;) {
    try {
      const result = await apiRequest<OperationResult>('/api/files/rename', {
        method: 'POST',
        body: JSON.stringify({ path, newName }),
      });
      await refreshViews();
      return { result, finalPath: result.path ?? path };
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) throw error;
      const strategy = await askConflict(error, 1);
      if (strategy === null) return null;
      try {
        const result = await apiRequest<OperationResult>('/api/files/rename', {
          method: 'POST',
          body: JSON.stringify({ path, newName, conflict: strategy }),
        });
        await refreshViews();
        return { result, finalPath: result.path ?? path };
      } catch (retryError) {
        if (retryError instanceof ApiError && retryError.status === 409) return null;
        throw retryError;
      }
    }
  }
}

export async function deleteFiles(paths: string[]): Promise<BulkResult> {
  const result = await apiRequest<BulkResult>('/api/files', {
    method: 'DELETE',
    body: JSON.stringify({ paths }),
  });
  await refreshViews();
  return result;
}

export async function previewDelete(paths: string[]): Promise<DeletePreview> {
  return apiRequest<DeletePreview>('/api/files/delete-preview', {
    method: 'POST',
    body: JSON.stringify({ paths }),
  });
}

/**
 * Moves items one at a time so a single conflict can be answered on its own;
 * choosing "do this for all" sends the rest of the selection as one request
 * with that strategy. A failed item never stops the others.
 */
export async function moveFiles(paths: string[], destination: string): Promise<BulkResult> {
  const items: BulkItem[] = [];
  let sharedStrategy: ConflictStrategy | null = null;

  for (let index = 0; index < paths.length; index++) {
    const current = paths[index];
    if (current === undefined) continue;
    const batch = sharedStrategy === null ? [current] : paths.slice(index);
    try {
      const result = await apiRequest<BulkResult>('/api/files/move', {
        method: 'POST',
        body: JSON.stringify({
          items: batch,
          destination,
          ...(sharedStrategy === null ? {} : { conflict: sharedStrategy }),
        }),
      });
      items.push(...result.items);
      index += batch.length - 1;
    } catch (error) {
      if (!(error instanceof ApiError) || error.status !== 409) {
        for (const path of batch) {
          items.push({ path, status: 'failed', reason: messageOf(error) });
        }
        index += batch.length - 1;
        continue;
      }

      const remaining = paths.length - index;
      const choice = await requestConflict(error.message, remaining);
      if (choice === null) {
        for (let rest = index; rest < paths.length; rest++) {
          const path = paths[rest];
          if (path === undefined) continue;
          items.push({ path, status: 'skipped', reason: 'The conflict was not resolved.' });
        }
        break;
      }

      if (choice.applyToAll) sharedStrategy = choice.strategy;

      const conflicted = paths[index];
      if (conflicted === undefined) continue;
      try {
        const result = await apiRequest<BulkResult>('/api/files/move', {
          method: 'POST',
          body: JSON.stringify({
            items: [conflicted],
            destination,
            conflict: choice.strategy,
          }),
        });
        items.push(...result.items);
      } catch (retryError) {
        items.push({ path: conflicted, status: 'failed', reason: messageOf(retryError) });
      }
    }
  }

  await refreshViews();
  return { items };
}

/** True while a conflict dialog is already waiting for an answer. */
export function conflictPending(): boolean {
  return getPendingConflict() !== null;
}

/**
 * Move plus the owner-facing feedback: a toast with Undo for 8 seconds, and
 * the per-item result for the inline banner when something failed (FR-025).
 */
export async function moveWithFeedback(paths: string[], destination: string): Promise<BulkResult> {
  const result = await moveFiles(paths, destination);
  const done = result.items.filter((item) => item.status === 'done');
  const failed = result.items.filter((item) => item.status !== 'done');

  if (done.length > 0) {
    // Undo puts each item back in the folder it came from.
    const byParent = new Map<string, string[]>();
    for (const item of done) {
      if (item.to === undefined) continue;
      const parent = parentFolder(item.path);
      const group = byParent.get(parent) ?? [];
      group.push(item.to);
      byParent.set(parent, group);
    }
    showUndoToast(`Moved ${done.length} ${done.length === 1 ? 'item' : 'items'}.`, async () => {
      for (const [parent, sources] of byParent) {
        if (sources.length === 0) continue;
        await moveFiles(sources, parent);
      }
    });
  }

  if (done.length === 0 && failed.length > 0) {
    toast.error(failed.length === 1 ? 'The item could not be moved.' : 'None of the items could be moved.');
  }
  return result;
}
